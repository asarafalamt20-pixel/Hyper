const express = require('express');
const session = require('express-session');
const FileStore = require('session-file-store')(session);
const bcrypt = require('bcryptjs');
const multer = require('multer');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const http = require('http');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
// Render terminates HTTPS at its proxy; trust it so secure session cookies work.
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e6 });
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
// Use the configured directory when writable. On Render Free there is no
// persistent disk; if /var/data is unavailable, fall back to writable /tmp
// so the service can still boot (data in /tmp is ephemeral across restarts).
let DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
let UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
let DB_FILE = path.join(DATA_DIR, 'hyper.json');
try {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.mkdirSync(path.join(DATA_DIR, 'sessions'), { recursive: true });
  fs.accessSync(DATA_DIR, fs.constants.W_OK);
} catch (err) {
  console.warn('Configured DATA_DIR is not writable:', DATA_DIR, err.message);
  DATA_DIR = process.env.FREE_DATA_DIR || '/tmp/hyper-data';
  UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
  DB_FILE = path.join(DATA_DIR, 'hyper.json');
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.mkdirSync(path.join(DATA_DIR, 'sessions'), { recursive: true });
  console.warn('Using temporary storage at', DATA_DIR, '- files and database may be lost when the service restarts or redeploys.');
}

const fresh = () => ({ accountTokens: [], creatorEarnings: [], withdrawalRequests: [], users: [], posts: [], likes: [], comments: [], follows: [], stories: [], messages: [], reports: [], blocks: [], saves: [], storyLikes: [], storyComments: [], storySaves: [], hiddenPosts: [], hiddenMessages: [], postViews: [], promotions: [], promotionRequests: [], storageRequests: [], ads: [], adFreeUsers: [], messageReactions: [], storagePacks: null, paymentInfo: {} });
let db;
try { db = fs.existsSync(DB_FILE) ? { ...fresh(), ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) } : fresh(); } catch (err) { console.error('Database file could not be read; refusing to start with an empty database to protect existing users:', err.message); process.exit(1); }
for (const k of Object.keys(fresh())) if (k !== 'storagePacks' && k !== 'paymentInfo' && !Array.isArray(db[k])) db[k] = [];
if (!db.storagePacks) db.storagePacks = [{id:'50mb',label:'50 MB',bytes:50*1024*1024,price:5,active:true},{id:'100mb',label:'100 MB',bytes:100*1024*1024,price:10,active:true},{id:'250mb',label:'250 MB',bytes:250*1024*1024,price:20,active:true},{id:'500mb',label:'500 MB',bytes:500*1024*1024,price:39,active:true},{id:'1gb',label:'1 GB',bytes:1024**3,price:69,active:true},{id:'2gb',label:'2 GB',bytes:2*1024**3,price:129,active:true},{id:'5gb',label:'5 GB',bytes:5*1024**3,price:299,active:true}];
if (!Array.isArray(db.creatorEarnings)) db.creatorEarnings = [];
if (!Array.isArray(db.withdrawalRequests)) db.withdrawalRequests = [];
if (!db.paymentInfo || typeof db.paymentInfo !== 'object') db.paymentInfo = {};
if (!Array.isArray(db.storageRequests)) db.storageRequests = [];
if (!Array.isArray(db.ads)) db.ads = [];
if (!Array.isArray(db.adFreeUsers)) db.adFreeUsers = [];
if (!Array.isArray(db.messageReactions)) db.messageReactions = [];
// Bootstrap the administrator from Render environment variables; never store a plaintext password in source code.
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const ADMIN_PASSWORD = String(process.env.ADMIN_PASSWORD || '');
if (ADMIN_EMAIL && ADMIN_PASSWORD.length >= 6) {
  let admin = db.users.find(u => u.email === ADMIN_EMAIL);
  if (!admin) { admin = { id: crypto.randomBytes(12).toString('hex'), name: 'HYPER Admin', email: ADMIN_EMAIL, bio: 'Administrator', avatar: '', createdAt: new Date().toISOString() }; db.users.push(admin); }
  admin.role = 'admin'; admin.password = bcrypt.hashSync(ADMIN_PASSWORD, 12);
  fs.writeFileSync(DB_FILE, JSON.stringify(db));
} else if (ADMIN_EMAIL || ADMIN_PASSWORD) { console.warn('Admin bootstrap skipped: set ADMIN_EMAIL and ADMIN_PASSWORD (at least 6 characters).'); }
function save() { const tmp = DB_FILE + '.tmp'; if (fs.existsSync(DB_FILE)) { try { fs.copyFileSync(DB_FILE, DB_FILE + '.bak'); } catch (e) { console.error('Database backup failed:', e.message); } } fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, DB_FILE); }
const id = () => crypto.randomBytes(12).toString('hex');
const clean = s => String(s || '').trim();
const publicUser = u => ({ id:u.id, name:u.name, email:u.email, role:u.role || 'user', bio:u.bio || '', avatar:u.avatar || '', cover:u.cover || '', createdAt:u.createdAt });
const getUser = req => db.users.find(u => u.id === req.session.userId && !u.suspended);
function auth(req,res,next) { const u=getUser(req); if(!u) return res.status(401).json({error:'Please log in first'}); req.user=u; next(); }
function issueAccountToken(u){const token=crypto.randomBytes(32).toString('hex');db.accountTokens=db.accountTokens.filter(x=>x.userId!==u.id);db.accountTokens.push({userId:u.id,tokenHash:crypto.createHash('sha256').update(token).digest('hex'),expiresAt:Date.now()+30*86400000});save();return token;}
function adminOnly(req,res,next) { if(req.user?.role !== 'admin') return res.status(403).json({error:'Admin access only'}); next(); }
function blocked(a,b) { return db.blocks.some(x => (x.from===a&&x.to===b)||(x.from===b&&x.to===a)); }
function userStorageFiles(uid) { const out=[]; for (const p of db.posts) if(p.userId===uid&&p.file) out.push({url:p.file,size:Number(p.size)||0}); for (const st of db.stories) if(st.userId===uid) { if(st.file) out.push({url:st.file,size:Number(st.size)||0}); if(st.audio) out.push({url:st.audio,size:Number(st.audioSize)||0}); } for (const m of db.messages) if(m.from===uid&&m.url) out.push({url:m.url,size:Number(m.size)||0}); const u=db.users.find(x=>x.id===uid); if(u?.avatar) out.push({url:u.avatar,size:Number(u.avatarSize)||0}); const unique=[...new Map(out.map(x=>[x.url,x])).values()]; return {files:unique,used:unique.reduce((n,x)=>n+x.size,0)}; }
function userStorageLimit(u) { return 500*1024*1024 + Math.max(0,Number(u.purchasedStorageBytes)||0); }
const APP_STORAGE_CAP_BYTES = 9 * 1000 * 1000 * 1000;
function allAppStorageBytes() {
  const entries=[];
  for (const p of db.posts) if(p.file) entries.push([p.file,Number(p.size)||0]);
  for (const st of db.stories) { if(st.file) entries.push([st.file,Number(st.size)||0]); if(st.audio) entries.push([st.audio,Number(st.audioSize)||0]); }
  for (const m of db.messages) if(m.url) entries.push([m.url,Number(m.size)||0]);
  for (const u of db.users) if(u.avatar) entries.push([u.avatar,Number(u.avatarSize)||0]);
  return [...new Map(entries.map(x=>[x[0],x])).values()].reduce((n,x)=>n+x[1],0);
}
async function deleteStoredFile(url) {
  if (!url) return;
  if (url.startsWith('/uploads/')) { try { fs.unlinkSync(path.join(UPLOAD_DIR,path.basename(url))); } catch {} }
}
function quotaUpload(middleware) { return (req,res,next)=>middleware(req,res,async err=>{ if(err) return next(err); const incoming=[...(req.file?[req.file]:[]),...(req.files?Object.values(req.files).flat():[])]; const total=incoming.reduce((n,f)=>n+(Number(f.size)||0),0); if(total){ const globalUsed=allAppStorageBytes(); if(globalUsed+total>APP_STORAGE_CAP_BYTES){ for(const f of incoming) try{fs.unlinkSync(f.path)}catch{} return res.status(413).json({error:'HYPER app storage limit reached (9 GB). Uploads are paused for everyone until files are deleted.',globalUsed,globalLimit:APP_STORAGE_CAP_BYTES}); } const used=userStorageFiles(req.user.id).used; if(used+total>userStorageLimit(req.user)){ for(const f of incoming) try{fs.unlinkSync(f.path)}catch{} return res.status(413).json({error:'Storage limit reached. Buy a Storage Pack or delete old uploads.',used,limit:userStorageLimit(req.user)}); } } next(); }); }
// Re-create the session directory immediately before FileStore initialization.
// Some hosts recreate the app working directory during deploys, so an earlier
// mkdir during data-directory setup is not sufficient on its own.
const SESSION_DIR = path.resolve(process.env.SESSION_DIR || path.join(DATA_DIR, 'sessions'));
try { fs.mkdirSync(SESSION_DIR, { recursive: true }); fs.accessSync(SESSION_DIR, fs.constants.W_OK); }
catch (err) {
  console.warn('Session directory unavailable:', SESSION_DIR, err.message);
  const fallbackSessionDir = path.join('/tmp', 'hyper-sessions');
  fs.mkdirSync(fallbackSessionDir, { recursive: true });
  fs.accessSync(fallbackSessionDir, fs.constants.W_OK);
  console.warn('Using temporary session directory:', fallbackSessionDir);
  process.env.SESSION_DIR = fallbackSessionDir;
}
const ACTIVE_SESSION_DIR = process.env.SESSION_DIR || SESSION_DIR;
const sessionMiddleware = session({ store:new FileStore({path:ACTIVE_SESSION_DIR,reapInterval:3600,ttl:30*86400}), secret:process.env.SESSION_SECRET || 'change-this-hyper-session-secret-before-production', resave:false, saveUninitialized:false, proxy:true,cookie:{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:30*86400000} });
app.use(helmet({ contentSecurityPolicy:false }));
app.use(express.json({limit:'2mb'}));
app.use(sessionMiddleware);
app.use(rateLimit({windowMs:15*60*1000,limit:500,standardHeaders:true,legacyHeaders:false}));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge:'1d', immutable:false }));
app.get('/', (req,res)=>res.sendFile(path.join(ROOT,'index.html')));
app.get('/index.html', (req,res)=>res.sendFile(path.join(ROOT,'index.html')));
const ioSession = require('express-socket.io-session');
io.use(ioSession(sessionMiddleware, { autoSave:true }));

const storage = multer.diskStorage({ destination:(req,file,cb)=>cb(null,UPLOAD_DIR), filename:(req,file,cb)=>cb(null,Date.now()+'-'+crypto.randomBytes(5).toString('hex')+path.extname(file.originalname).toLowerCase()) });
function fileUrl(file) { return file?.filename ? '/uploads/'+file.filename : ''; }
const upload = multer({ storage, limits:{fileSize:100*1024*1024}, fileFilter:(req,file,cb)=>{
  const ext=path.extname(file.originalname).toLowerCase();
  const allowed=['.jpg','.jpeg','.png','.gif','.webp','.avif','.mp4','.m4v','.webm','.mov','.3gp','.mkv','.pdf','.doc','.docx','.xls','.xlsx','.ppt','.pptx','.csv','.txt','.zip','.mp3','.m4a','.aac','.ogg','.wav'];
  const mediaExt=['.jpg','.jpeg','.png','.gif','.webp','.avif','.mp4','.m4v','.webm','.mov','.3gp','.mkv'];
  const ok=allowed.includes(ext) && (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/') || file.mimetype.startsWith('audio/') || mediaExt.includes(ext) || /pdf|msword|officedocument|excel|powerpoint|zip|text\/|audio\//i.test(file.mimetype));
  cb(ok ? null : new Error('Unsupported file type. Choose JPG, PNG, MP4, MOV, WEBM or a document.'), ok);
}});

app.get('/health',(req,res)=>{const appStorageBytes=allAppStorageBytes();res.json({ok:true,app:'HYPER',mediaStorage:'local-server-disk',sessionStore:'file',sessionDirectoryReady:fs.existsSync(ACTIVE_SESSION_DIR),appStorageBytes,appStorageLimitBytes:APP_STORAGE_CAP_BYTES,uploadsPaused:appStorageBytes>=APP_STORAGE_CAP_BYTES});});
app.get('/api/me',(req,res)=>{ const u=getUser(req); res.json({user:u?publicUser(u):null}); });
app.get('/api/admin/overview',auth,adminOnly,(req,res)=>res.json({stats:{users:db.users.length,posts:db.posts.length,stories:db.stories.length,messages:db.messages.length,reports:db.reports.length},users:db.users.map(u=>({...publicUser(u),suspended:!!u.suspended,adFree:!!u.adFree}))}));
app.post('/api/admin/users/:id/suspend',auth,adminOnly,(req,res)=>{const u=db.users.find(x=>x.id===req.params.id);if(!u||u.id===req.user.id)return res.status(400).json({error:'Invalid user'});u.suspended=!u.suspended;save();res.json({suspended:u.suspended});});
app.post('/api/admin/users/:id/promote',auth,adminOnly,(req,res)=>{const u=db.users.find(x=>x.id===req.params.id);if(!u)return res.status(404).json({error:'User not found'});const role=clean(req.body.role||'creator');if(!['user','creator'].includes(role))return res.status(400).json({error:'Invalid role'});u.role=role;u.promotedAt=role==='creator'?new Date().toISOString():null;save();res.json({user:publicUser(u)});});
// Fetch titles only through trusted provider oEmbed endpoints (never fetch arbitrary user URLs).
app.get('/api/admin/link-title',auth,adminOnly,async(req,res)=>{
 let u;try{u=new URL(String(req.query.url||''));}catch{return res.status(400).json({error:'Valid link paste karein'});}
 if(u.protocol!=='https:'||u.username||u.password)return res.status(400).json({error:'Public HTTPS link required'});
 const host=u.hostname.toLowerCase().replace(/^www\./,'');
 let endpoint=null;
 if(['youtube.com','m.youtube.com','youtu.be'].includes(host))endpoint='https://www.youtube.com/oembed?format=json&url='+encodeURIComponent(u.toString());
 else if(host==='vimeo.com'||host.endsWith('.vimeo.com'))endpoint='https://vimeo.com/api/oembed.json?url='+encodeURIComponent(u.toString());
 else if(host==='dailymotion.com'||host==='dai.ly')endpoint='https://www.dailymotion.com/services/oembed?format=json&url='+encodeURIComponent(u.toString());
 else if(host==='open.spotify.com')endpoint='https://open.spotify.com/oembed?url='+encodeURIComponent(u.toString());
 if(!endpoint)return res.json({title:'',source:host,detected:false,message:'Is website ka automatic title provider support nahi karta. Title manually likh sakte hain.'});
 try{
  const r=await fetch(endpoint,{headers:{'User-Agent':'HYPER-LinkTitle/1.0'},signal:AbortSignal.timeout(5000)});
  if(!r.ok)throw new Error('Provider title unavailable');
  const data=await r.json();const title=clean(data.title||'').slice(0,180);
  if(!title)throw new Error('Title not found');
  res.json({title,source:host,detected:true});
 }catch(e){res.json({title:'',source:host,detected:false,message:'Title detect nahi hua. Aap title manually bhar sakte hain.'});}
});
app.post('/api/admin/online-videos',auth,adminOnly,(req,res)=>{
 const title=clean(req.body.title).slice(0,180),raw=String(req.body.url||'').trim(),mode=clean(req.body.mode||'auto');
 if(!raw)return res.status(400).json({error:'Link zaroori hai'});
 let u;try{u=new URL(raw)}catch{return res.status(400).json({error:'Valid website URL paste karein'});}
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return res.status(400).json({error:'Only public http/https links are allowed'});
 if(!['auto','video','embed','link','image','audio'].includes(mode))return res.status(400).json({error:'Invalid content type'});
 const placement=clean(req.body.placement||'home');if(!['home','reels'].includes(placement))return res.status(400).json({error:'Invalid placement'});const post={id:id(),userId:req.user.id,caption:title||u.hostname.replace(/^www\./,''),type:placement==='reels'?'short':'online_video',file:'',fileName:'',mime:'',size:0,audioUrl:'',externalUrl:u.toString(),externalMode:mode,createdAt:new Date().toISOString(),pinned:false};db.posts.push(post);save();res.json({post});
});
app.get('/api/ads',auth,(req,res)=>{const exempt=db.adFreeUsers.includes(req.user.id);res.json({ads:exempt?[]:db.ads.filter(a=>a.active),adFree:exempt});});
app.get('/api/admin/ads',auth,adminOnly,(req,res)=>res.json({ads:db.ads,adFreeUsers:db.adFreeUsers}));
app.post('/api/admin/ads',auth,adminOnly,(req,res)=>{const title=clean(req.body.title).slice(0,120),url=String(req.body.url||'').trim(),format=clean(req.body.format||'link'),target=clean(req.body.target||'both'),slot=clean(req.body.slot||'mid');if(!title||!url)return res.status(400).json({error:'Ad title aur link zaroori hain'});let u;try{u=new URL(url)}catch{return res.status(400).json({error:'Valid ad URL required'})}if(!['http:','https:'].includes(u.protocol))return res.status(400).json({error:'Only public HTTP/HTTPS links allowed'});if(!['link','video','image'].includes(format)||!['short','long','both'].includes(target)||!['pre','mid','both'].includes(slot))return res.status(400).json({error:'Invalid ad settings'});const ad={id:id(),title,url:u.toString(),format,target,slot,active:true,createdAt:new Date().toISOString()};db.ads.push(ad);save();res.json({ad});});
app.post('/api/admin/ads/:id/toggle',auth,adminOnly,(req,res)=>{const ad=db.ads.find(a=>a.id===req.params.id);if(!ad)return res.status(404).json({error:'Ad not found'});ad.active=!ad.active;save();res.json({ad});});
app.delete('/api/admin/ads/:id',auth,adminOnly,(req,res)=>{db.ads=db.ads.filter(a=>a.id!==req.params.id);save();res.json({ok:true});});
app.post('/api/admin/users/:id/ad-free',auth,adminOnly,(req,res)=>{const u=db.users.find(x=>x.id===req.params.id);if(!u)return res.status(404).json({error:'User not found'});const on=!!req.body.enabled;u.adFree=on;if(on&&!db.adFreeUsers.includes(u.id))db.adFreeUsers.push(u.id);if(!on)db.adFreeUsers=db.adFreeUsers.filter(x=>x!==u.id);save();res.json({adFree:on});});
app.post('/api/admin/posts/:id/pin',auth,adminOnly,(req,res)=>{const p=db.posts.find(x=>x.id===req.params.id);if(!p)return res.status(404).json({error:'Post not found'});p.pinned=!!req.body.pinned;p.pinnedAt=p.pinned?new Date().toISOString():null;save();res.json({post:{id:p.id,pinned:p.pinned}});});
app.post('/api/admin/posts/:id/placement',auth,adminOnly,(req,res)=>{const p=db.posts.find(x=>x.id===req.params.id);if(!p)return res.status(404).json({error:'Post not found'});const placement=clean(req.body.placement||'none');if(!['none','home','reels'].includes(placement))return res.status(400).json({error:'Choose Home, Shorts or None'});const position=Math.max(1,Math.min(999,Math.floor(Number(req.body.position)||1)));p.featuredPlacement=placement;p.featuredPosition=placement==='none'?null:position;p.pinned=placement==='home';p.pinnedAt=p.pinned?new Date().toISOString():null;save();res.json({post:{id:p.id,featuredPlacement:p.featuredPlacement,featuredPosition:p.featuredPosition}});});
app.post('/api/admin/promotions',auth,adminOnly,(req,res)=>{const p=db.posts.find(x=>x.id===clean(req.body.postId));const target=Math.max(1,Math.min(1000000,Number(req.body.targetViews)||0));const days=Math.max(1,Math.min(365,Math.floor(Number(req.body.days)||1)));if(!p||!target)return res.status(400).json({error:'Choose a post and valid target reach'});const now=Date.now();const item={id:id(),postId:p.id,targetViews:target,status:'active',days,priority:Math.max(1,Math.min(100,Number(req.body.priority)||1)),createdAt:new Date(now).toISOString(),expiresAt:new Date(now+days*86400000).toISOString(),createdBy:req.user.id};db.promotions.push(item);save();res.json({promotion:item});});
app.get('/api/admin/promotions',auth,adminOnly,(req,res)=>res.json({promotions:db.promotions.map(x=>({...x,status:x.status==='active'&&x.expiresAt&&new Date(x.expiresAt).getTime()<=Date.now()?'expired':x.status,post:db.posts.find(p=>p.id===x.postId)||null})).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))}));
app.post('/api/admin/promotions/:id/stop',auth,adminOnly,(req,res)=>{const x=db.promotions.find(p=>p.id===req.params.id);if(!x)return res.status(404).json({error:'Promotion not found'});x.status='stopped';x.stoppedAt=new Date().toISOString();x.stoppedBy=req.user.id;save();res.json({ok:true});});
app.post('/api/posts/:id/view',auth,(req,res)=>{const p=db.posts.find(x=>x.id===req.params.id);if(!p)return res.status(404).json({error:'Post not found'});if(!db.postViews.some(v=>v.postId===p.id&&v.userId===req.user.id)){db.postViews.push({postId:p.id,userId:req.user.id,createdAt:new Date().toISOString()});save();}res.json({views:db.postViews.filter(v=>v.postId===p.id).length});});
app.delete('/api/posts/:id',auth,async (req,res)=>{const p=db.posts.find(x=>x.id===req.params.id);if(!p)return res.status(404).json({error:'Post not found'});if(p.userId!==req.user.id&&req.user.role!=='admin')return res.status(403).json({error:'Only the post owner or admin can delete this post'});await deleteStoredFile(p.file);db.posts=db.posts.filter(x=>x.id!==p.id);db.likes=db.likes.filter(x=>x.postId!==p.id);db.saves=db.saves.filter(x=>x.postId!==p.id);db.comments=db.comments.filter(x=>x.postId!==p.id);save();res.json({ok:true});});
app.post('/api/register', async(req,res)=>{
 const name=clean(req.body.name).slice(0,40), email=clean(req.body.email).toLowerCase(), password=String(req.body.password||''), phone=String(req.body.phone||'').replace(/\D/g,'').slice(-15);
 if(name.length<2 || !/^\S+@\S+\.\S+$/.test(email) || password.length<8) return res.status(400).json({error:'Name, valid email and password (8+ characters) are required'});
 if(phone && (phone.length<10 || phone.length>15)) return res.status(400).json({error:'Enter a valid mobile number'});
 if(db.users.some(u=>u.email===email)) return res.status(409).json({error:'Email already registered'});
 if(phone && db.users.some(u=>u.phone===phone)) return res.status(409).json({error:'Mobile number already registered'});
 const u={id:id(),name,email,phone,password:await bcrypt.hash(password,12),bio:'',avatar:'',createdAt:new Date().toISOString()}; db.users.push(u); save(); req.session.userId=u.id; res.json({user:publicUser(u),accountToken:issueAccountToken(u)});
});
app.post('/api/login', async(req,res)=>{
 const email=clean(req.body.email).toLowerCase(), phone=String(req.body.phone||'').replace(/\D/g,'').slice(-15), password=String(req.body.password||''); const u=db.users.find(x=>email?x.email===email:(phone&&String(x.phone||'').replace(/\D/g,'').slice(-15)===phone));
 if(!u || !(await bcrypt.compare(password,u.password))) return res.status(401).json({error:'Email or password is incorrect'});
 if(u.suspended) return res.status(403).json({error:'Account is suspended'}); req.session.userId=u.id; res.json({user:publicUser(u),accountToken:issueAccountToken(u)});
});
app.post('/api/account/switch',(req,res)=>{const email=clean(req.body.email).toLowerCase(),token=String(req.body.token||'');const u=db.users.find(x=>x.email===email&&!x.suspended);const hash=crypto.createHash('sha256').update(token).digest('hex');const record=db.accountTokens.find(x=>u&&x.userId===u.id&&x.tokenHash===hash&&x.expiresAt>Date.now());if(!record)return res.status(401).json({error:'This device is not trusted for that account. Please log in once.'});req.session.userId=u.id;res.json({user:publicUser(u)});});
app.post('/api/logout',auth,(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/settings',auth,(req,res)=>res.json({hideLikes:!!req.user.hideLikes,blockedUsers:db.blocks.filter(x=>x.from===req.user.id).map(x=>publicUser(db.users.find(u=>u.id===x.to)).id)}));
app.put('/api/settings',auth,(req,res)=>{req.user.hideLikes=!!req.body.hideLikes;save();res.json({ok:true,hideLikes:req.user.hideLikes});});
app.get('/api/blocks',auth,(req,res)=>res.json({users:db.blocks.filter(x=>x.from===req.user.id).map(x=>db.users.find(u=>u.id===x.to)).filter(Boolean).map(publicUser)}));
app.post('/api/users/:id/block',auth,(req,res)=>{const target=req.params.id;if(target===req.user.id||!db.users.some(u=>u.id===target))return res.status(400).json({error:'Invalid user'});if(!db.blocks.some(x=>x.from===req.user.id&&x.to===target))db.blocks.push({from:req.user.id,to:target,createdAt:new Date().toISOString()});db.messages=db.messages.filter(m=>!((m.from===req.user.id&&m.to===target)||(m.from===target&&m.to===req.user.id)));save();res.json({blocked:true});});
app.delete('/api/users/:id/block',auth,(req,res)=>{db.blocks=db.blocks.filter(x=>!(x.from===req.user.id&&x.to===req.params.id));save();res.json({blocked:false});});
app.get('/api/feed',(req,res)=>{
 const me=getUser(req), type=clean(req.query.type), q=clean(req.query.q).toLowerCase();
 const active=db.promotions.filter(x=>x.status==='active'&&(!x.expiresAt||new Date(x.expiresAt).getTime()>Date.now()));
 const promoted=new Map(active.map(x=>[x.postId,x]));
 let posts=db.posts.filter(p=>{ const owner=db.users.find(u=>u.id===p.userId); return owner&&!owner.suspended&&(!me||!blocked(me.id,p.userId))&&(!me||!db.hiddenPosts.some(h=>h.userId===me.id&&h.postId===p.id))&&(!type||(type==='video'?(p.type==='video'||p.type==='short'||p.type==='online_video'):p.type===type))&&(!q||(p.caption||'').toLowerCase().includes(q)||owner.name.toLowerCase().includes(q)); }).sort((a,b)=>{const targetPlacement=type==='short'?'reels':'home';const af=a.featuredPlacement===targetPlacement,bf=b.featuredPlacement===targetPlacement;if(af!==bf)return af?-1:1;if(af&&bf&&(Number(a.featuredPosition)||999)!==(Number(b.featuredPosition)||999))return (Number(a.featuredPosition)||999)-(Number(b.featuredPosition)||999);if(!!a.pinned!==!!b.pinned)return a.pinned?-1:1;const pa=promoted.get(a.id),pb=promoted.get(b.id);if(pa&&pb)return (Number(pb.priority)||1)-(Number(pa.priority)||1)||String(pb.createdAt).localeCompare(String(pa.createdAt));if(pa)return -1;if(pb)return 1;return b.createdAt.localeCompare(a.createdAt)}).slice(0,100);
 res.json({posts:posts.map(p=>({...p,promoted:promoted.has(p.id),promotion:promoted.get(p.id)||null,user:publicUser(db.users.find(u=>u.id===p.userId)),likes:db.likes.filter(x=>x.postId===p.id).length,comments:db.comments.filter(x=>x.postId===p.id).length,views:db.postViews.filter(x=>x.postId===p.id).length,liked:!!me&&db.likes.some(x=>x.postId===p.id&&x.userId===me.id),saved:!!me&&db.saves.some(x=>x.postId===p.id&&x.userId===me.id),hideLikes:!!me&&!!me.hideLikes,following:!!me&&db.follows.some(f=>f.from===me.id&&f.to===p.userId)}))});
});
app.get('/api/discover',(req,res)=>{
 const me=getUser(req), q=clean(req.query.q).toLowerCase();
 if(!q)return res.json({users:[],posts:[]});
 const users=db.users.filter(u=>!u.suspended&&u.id!==me?.id&&!blocked(me?.id||'',u.id)&&u.name.toLowerCase().includes(q)).slice(0,25).map(u=>({...publicUser(u),isFollowing:!!me&&db.follows.some(f=>f.from===me.id&&f.to===u.id)}));
 const posts=db.posts.filter(p=>{const owner=db.users.find(u=>u.id===p.userId);return owner&&!owner.suspended&&(!me||!blocked(me.id,p.userId))&&(!me||!db.hiddenPosts.some(h=>h.userId===me.id&&h.postId===p.id))&&((p.caption||'').toLowerCase().includes(q)||owner.name.toLowerCase().includes(q));}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,60);
 res.json({users,posts:posts.map(p=>({...p,user:publicUser(db.users.find(u=>u.id===p.userId)),likes:db.likes.filter(x=>x.postId===p.id).length,comments:db.comments.filter(x=>x.postId===p.id).length,views:db.postViews.filter(x=>x.postId===p.id).length,liked:!!me&&db.likes.some(x=>x.postId===p.id&&x.userId===me.id),saved:!!me&&db.saves.some(x=>x.postId===p.id&&x.userId===me.id),hideLikes:!!me&&!!me.hideLikes,following:!!me&&db.follows.some(f=>f.from===me.id&&f.to===p.userId)}))});
});
app.post('/api/posts',auth,(req,res)=>{ if(req.user.role!=='admin') return res.status(403).json({error:'Only admin can publish Home videos/posts. Users can publish Stories only.'}); return quotaUpload(upload.single('file'))(req,res,()=>{
 const caption=clean(req.body.caption).slice(0,2000), file=req.file; const ext=file?path.extname(file.originalname).toLowerCase():''; const isVideo=!!file&&(file.mimetype.startsWith('video/')||['.mp4','.m4v','.webm','.mov','.3gp','.mkv'].includes(ext)); let type=file?(isVideo?(req.body.kind==='short'?'short':'video'):'image'):'text';
 if(req.body.kind==='short' && (!file || !isVideo)) return res.status(400).json({error:'A video file is required for a Short'});
 if(!caption&&!file) return res.status(400).json({error:'Write something or choose a photo/video'});
 let audioUrl=''; try { const raw=String(req.body.audioUrl||'').trim(); if(raw){ const u=new URL(raw); if(!['http:','https:'].includes(u.protocol)) throw new Error('Invalid audio URL'); audioUrl=u.toString(); } } catch { return res.status(400).json({error:'Song link must be a valid http/https audio URL'}); } const p={id:id(),userId:req.user.id,caption,type,file:file?fileUrl(file):'',fileName:file?.originalname||'',mime:file?.mimetype||'',size:file?.size||0,audioUrl,createdAt:new Date().toISOString()}; db.posts.push(p); save(); res.json({post:p});
 });
});
app.post('/api/posts/:id/like',auth,(req,res)=>{const p=db.posts.find(x=>x.id===req.params.id);if(!p)return res.status(404).json({error:'Post not found'});let i=db.likes.findIndex(x=>x.postId===p.id&&x.userId===req.user.id);if(i>=0)db.likes.splice(i,1);else db.likes.push({postId:p.id,userId:req.user.id});save();res.json({liked:i<0});});
app.post('/api/posts/:id/save',auth,(req,res)=>{const p=db.posts.find(x=>x.id===req.params.id);if(!p)return res.status(404).json({error:'Post not found'});const i=db.saves.findIndex(x=>x.postId===p.id&&x.userId===req.user.id);if(i>=0)db.saves.splice(i,1);else db.saves.push({postId:p.id,userId:req.user.id});save();res.json({saved:i<0});});
app.post('/api/posts/:id/hide',auth,(req,res)=>{const p=db.posts.find(x=>x.id===req.params.id);if(!p)return res.status(404).json({error:'Post not found'});const i=db.hiddenPosts.findIndex(x=>x.userId===req.user.id&&x.postId===p.id);if(i>=0)db.hiddenPosts.splice(i,1);else db.hiddenPosts.push({userId:req.user.id,postId:p.id});save();res.json({hidden:i<0});});
app.get('/api/posts/:id/comments',(req,res)=>{ const comments=db.comments.filter(c=>c.postId===req.params.id).map(c=>{ const u=db.users.find(x=>x.id===c.userId)||{id:'',name:'Deleted',email:''}; return {...c,user:publicUser(u)}; }); res.json({comments}); });
app.post('/api/posts/:id/comments',auth,(req,res)=>{const body=clean(req.body.body).slice(0,600);if(!body)return res.status(400).json({error:'Comment is empty'});db.comments.push({id:id(),postId:req.params.id,userId:req.user.id,body,createdAt:new Date().toISOString()});save();res.json({ok:true});});
app.get('/api/users/search',auth,(req,res)=>{const q=clean(req.query.q).toLowerCase(),digits=q.replace(/\D/g,'');res.json({users:db.users.filter(u=>!u.suspended&&u.id!==req.user.id&&!blocked(u.id,req.user.id)&&(u.name.toLowerCase().includes(q)||(digits.length>=6&&String(u.phone||'').endsWith(digits)))).slice(0,40).map(publicUser)});});
app.get('/api/users/:id',(req,res)=>{const viewer=getUser(req);if(viewer&&blocked(viewer.id,req.params.id))return res.status(404).json({error:'User not found'});const u=db.users.find(x=>x.id===req.params.id&&!x.suspended);if(!u)return res.status(404).json({error:'User not found'});const posts=db.posts.filter(p=>p.userId===u.id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));res.json({user:{...publicUser(u),phone:viewer&&(db.messages.some(m=>(m.from===viewer.id&&m.to===u.id)||(m.from===u.id&&m.to===viewer.id))||db.follows.some(f=>(f.from===viewer.id&&f.to===u.id)||(f.from===u.id&&f.to===viewer.id)))?(u.phone||''):''},posts:posts.filter(p=>p.type!=='short'),reels:posts.filter(p=>p.type==='short'),postCount:posts.filter(p=>p.type!=='short').length,reelCount:posts.filter(p=>p.type==='short').length,followers:db.follows.filter(x=>x.to===u.id).length,following:db.follows.filter(x=>x.from===u.id).length,isFollowing:!!viewer&&db.follows.some(x=>x.from===viewer.id&&x.to===u.id)});});
app.post('/api/users/:id/follow',auth,(req,res)=>{const target=req.params.id;if(target===req.user.id||!db.users.some(u=>u.id===target)||blocked(target,req.user.id))return res.status(400).json({error:'Cannot follow this user'});const i=db.follows.findIndex(x=>x.from===req.user.id&&x.to===target);if(i>=0)db.follows.splice(i,1);else db.follows.push({from:req.user.id,to:target});save();res.json({following:i<0});});
app.get('/api/users/:id/followers',auth,(req,res)=>res.json({users:db.follows.filter(x=>x.to===req.params.id).map(x=>db.users.find(u=>u.id===x.from)).filter(Boolean).map(publicUser)}));
app.get('/api/users/:id/following',auth,(req,res)=>res.json({users:db.follows.filter(x=>x.from===req.params.id).map(x=>db.users.find(u=>u.id===x.to)).filter(Boolean).map(publicUser)}));
app.put('/api/profile',auth,quotaUpload(upload.fields([{name:'avatar',maxCount:1},{name:'cover',maxCount:1}])),(req,res)=>{const avatar=req.files?.avatar?.[0],cover=req.files?.cover?.[0];if(avatar&&!avatar.mimetype.startsWith('image/'))return res.status(400).json({error:'Profile photo must be an image'});if(cover&&!cover.mimetype.startsWith('image/'))return res.status(400).json({error:'Cover photo must be an image'});if(avatar){req.user.avatar=fileUrl(avatar);req.user.avatarSize=avatar.size;}if(cover){req.user.cover=fileUrl(cover);req.user.coverSize=cover.size;}save();res.json({ok:true,user:publicUser(req.user)});});
app.get('/api/stories',(req,res)=>{ const me=getUser(req); const now=Date.now(); db.stories=db.stories.filter(s=>new Date(s.expiresAt).getTime()>now); const stories=db.stories.filter(s=>!me||!blocked(me.id,s.userId)).map(s=>{ const u=db.users.find(x=>x.id===s.userId)||{id:'',name:'Unknown',email:''}; return {...s,user:publicUser(u)}; }); res.json({stories}); });
app.post('/api/stories',auth,quotaUpload(upload.fields([{name:'file',maxCount:1},{name:'audio',maxCount:1}])) ,(req,res)=>{const body=clean(req.body.body).slice(0,180),file=req.files?.file?.[0],audio=req.files?.audio?.[0];if(!body&&!file)return res.status(400).json({error:'Write a story or choose a photo/video'});if(file&&!/^(image|video)\//.test(file.mimetype))return res.status(400).json({error:'Story attachment must be a photo or video'});if(audio&&!audio.mimetype.startsWith('audio/'))return res.status(400).json({error:'Choose an audio song file'});let audioUrl='';try{const raw=String(req.body.audioUrl||'').trim();if(raw){const u=new URL(raw);if(!['http:','https:'].includes(u.protocol))throw new Error();audioUrl=u.toString();}}catch{return res.status(400).json({error:'Song link must be a valid http/https audio URL'});}const story={id:id(),userId:req.user.id,body,file:file?fileUrl(file):'',fileName:file?.originalname||'',mime:file?.mimetype||'',size:file?.size||0,audio:audio?fileUrl(audio):'',audioName:audio?.originalname||'',audioSize:audio?.size||0,audioUrl,createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString()};db.stories.push(story);save();res.json({ok:true,story});});
app.post('/api/stories/:id/like',auth,(req,res)=>{const s=db.stories.find(x=>x.id===req.params.id);if(!s)return res.status(404).json({error:'Story not found'});const i=db.storyLikes.findIndex(x=>x.storyId===s.id&&x.userId===req.user.id);if(i>=0)db.storyLikes.splice(i,1);else db.storyLikes.push({storyId:s.id,userId:req.user.id});save();res.json({liked:i<0});});
app.post('/api/stories/:id/save',auth,(req,res)=>{const s=db.stories.find(x=>x.id===req.params.id);if(!s)return res.status(404).json({error:'Story not found'});const i=db.storySaves.findIndex(x=>x.storyId===s.id&&x.userId===req.user.id);if(i>=0)db.storySaves.splice(i,1);else db.storySaves.push({storyId:s.id,userId:req.user.id});save();res.json({saved:i<0});});
app.get('/api/stories/:id/comments',(req,res)=>res.json({comments:db.storyComments.filter(x=>x.storyId===req.params.id).map(c=>({...c,user:publicUser(db.users.find(u=>u.id===c.userId)||{id:'',name:'Deleted',email:''})}))}));
app.post('/api/stories/:id/comments',auth,(req,res)=>{const body=clean(req.body.body).slice(0,400);if(!body)return res.status(400).json({error:'Comment is empty'});if(!db.stories.some(x=>x.id===req.params.id))return res.status(404).json({error:'Story not found'});db.storyComments.push({id:id(),storyId:req.params.id,userId:req.user.id,body,createdAt:new Date().toISOString()});save();res.json({ok:true});});
app.post('/api/contacts/match',auth,(req,res)=>{const raw=Array.isArray(req.body?.phones)?req.body.phones:[];const normalized=[...new Set(raw.map(v=>String(v||'').replace(/\D/g,'').slice(-10)).filter(v=>v.length===10))].slice(0,500);const set=new Set(normalized);const users=db.users.filter(u=>u.id!==req.user.id&&!u.suspended&&u.phone&&set.has(String(u.phone).replace(/\D/g,'').slice(-10))&&!blocked(u.id,req.user.id));const matched=new Set(users.map(u=>String(u.phone).replace(/\D/g,'').slice(-10)));res.json({users:users.map(publicUser),matched:users.length,notOnHyper:normalized.filter(n=>!matched.has(n)).length,checked:normalized.length});});
app.get('/api/contacts',auth,(req,res)=>{const ids=[...new Set([...db.follows.filter(x=>x.from===req.user.id).map(x=>x.to),...db.follows.filter(x=>x.to===req.user.id).map(x=>x.from),...db.messages.filter(m=>m.from===req.user.id||m.to===req.user.id).map(m=>m.from===req.user.id?m.to:m.from)])].filter(x=>x!==req.user.id&&!blocked(x,req.user.id));res.json({users:ids.map(x=>db.users.find(u=>u.id===x)).filter(Boolean).map(u=>({...publicUser(u),phone:u.phone||''}))});});
app.get('/api/messages/:id',auth,(req,res)=>{if(blocked(req.user.id,req.params.id))return res.status(403).json({error:'Chat unavailable'});const thread=db.messages.filter(m=>((m.from===req.user.id&&m.to===req.params.id)||(m.from===req.params.id&&m.to===req.user.id))&&!db.hiddenMessages.some(h=>h.userId===req.user.id&&h.messageId===m.id));let changed=false;for(const m of thread){if(m.to===req.user.id&&!m.seenAt){m.seenAt=new Date().toISOString();changed=true;}}if(changed)save();res.json({messages:thread.slice(-200).map(m=>({...m,reactions:db.messageReactions.filter(x=>x.messageId===m.id),post:m.postId?db.posts.find(p=>p.id===m.postId)||null:null}))});});
app.post('/api/messages/:id/:messageId/reaction',auth,(req,res)=>{const m=db.messages.find(x=>x.id===req.params.messageId&&((x.from===req.user.id&&x.to===req.params.id)||(x.to===req.user.id&&x.from===req.params.id)));if(!m)return res.status(404).json({error:'Message not found'});const emoji=clean(req.body.emoji);if(!['❤️','😂','👍','😮','😢','🔥'].includes(emoji))return res.status(400).json({error:'Unsupported reaction'});db.messageReactions=db.messageReactions.filter(x=>!(x.messageId===m.id&&x.userId===req.user.id));db.messageReactions.push({messageId:m.id,userId:req.user.id,emoji,createdAt:new Date().toISOString()});save();res.json({ok:true,reactions:db.messageReactions.filter(x=>x.messageId===m.id)});});
app.patch('/api/messages/:id/:messageId',auth,(req,res)=>{const m=db.messages.find(x=>x.id===req.params.messageId&&x.from===req.user.id&&x.to===req.params.id);if(!m)return res.status(404).json({error:'Message not found or not yours'});if(m.type!=='text')return res.status(400).json({error:'Only text messages can be edited'});if(Date.now()-new Date(m.createdAt).getTime()>15*60*1000)return res.status(403).json({error:'Messages can only be edited within 15 minutes'});const body=clean(req.body.body).slice(0,3000);if(!body)return res.status(400).json({error:'Message cannot be empty'});m.body=body;m.editedAt=new Date().toISOString();save();const out={...m};io.to('user:'+req.params.id).emit('message:updated',out);res.json({message:out});});
app.delete('/api/messages/:id/:messageId',auth,(req,res)=>{const m=db.messages.find(x=>x.id===req.params.messageId&&((x.from===req.user.id&&x.to===req.params.id)||(x.to===req.user.id&&x.from===req.params.id)));if(!m)return res.status(404).json({error:'Message not found'});const mode=String(req.query.mode||'me');if(mode==='everyone'){if(m.from!==req.user.id)return res.status(403).json({error:'Only sender can unsend for everyone'});db.messages=db.messages.filter(x=>x.id!==m.id);io.to('user:'+req.params.id).emit('message:deleted',{id:m.id});}else db.hiddenMessages.push({userId:req.user.id,messageId:m.id});save();res.json({ok:true});});
app.delete('/api/messages/:id',auth,(req,res)=>{const id2=req.params.id;db.hiddenMessages.push(...db.messages.filter(m=>(m.from===req.user.id&&m.to===id2)||(m.from===id2&&m.to===req.user.id)).map(m=>({userId:req.user.id,messageId:m.id})));save();res.json({ok:true});});
app.post('/api/messages/:id/share',auth,(req,res)=>{const to=req.params.id,post=db.posts.find(p=>p.id===clean(req.body.postId));if(!db.users.some(u=>u.id===to)||blocked(req.user.id,to))return res.status(404).json({error:'User not found'});if(!post)return res.status(404).json({error:'Post not found'});const m={id:id(),from:req.user.id,to,body:post.caption||'Shared a post',type:'post',postId:post.id,createdAt:new Date().toISOString()};db.messages.push(m);save();const out={...m,post};io.to('user:'+to).emit('message',out);res.json({message:out});});
app.post('/api/messages/:id/share-message',auth,(req,res)=>{const to=req.params.id,source=db.messages.find(m=>m.id===clean(req.body.messageId)&&((m.from===req.user.id&&m.to===clean(req.body.sourcePeerId))||(m.to===req.user.id&&m.from===clean(req.body.sourcePeerId))));if(!db.users.some(u=>u.id===to)||blocked(req.user.id,to))return res.status(404).json({error:'Recipient not found'});if(!source||!['image','video','audio','file','post'].includes(source.type))return res.status(404).json({error:'Media message not found'});const copy={id:id(),from:req.user.id,to,body:source.body||'Shared media',type:source.type,url:source.url||'',fileName:source.fileName||'',mime:source.mime||'',size:source.size||0,postId:source.postId||null,createdAt:new Date().toISOString()};db.messages.push(copy);save();io.to('user:'+to).emit('message',copy);res.json({message:copy});});
app.post('/api/messages/:id/share-contact',auth,(req,res)=>{const to=req.params.id;if(!db.users.some(u=>u.id===to)||blocked(req.user.id,to))return res.status(404).json({error:'Recipient not found'});const card={id:req.user.id,name:req.user.name,phone:req.user.phone||'',avatar:req.user.avatar||'',email:req.user.email||''};const m={id:id(),from:req.user.id,to,body:'Shared a contact',type:'contact',contact:card,createdAt:new Date().toISOString()};db.messages.push(m);save();io.to('user:'+to).emit('message',m);res.json({message:m});});
app.post('/api/messages/:id',auth,quotaUpload(upload.single('file')),(req,res)=>{const to=req.params.id;if(!db.users.some(u=>u.id===to)||blocked(req.user.id,to))return res.status(404).json({error:'User not found'});const body=clean(req.body.body).slice(0,3000),f=req.file;if(!body&&!f)return res.status(400).json({error:'Message or attachment required'});const m={id:id(),from:req.user.id,to,body,type:f?(f.mimetype.startsWith('image/')?'image':f.mimetype.startsWith('video/')?'video':f.mimetype.startsWith('audio/')?'audio':'file'):'text',url:f?fileUrl(f):'',fileName:f?.originalname||'',mime:f?.mimetype||'',size:f?.size||0,createdAt:new Date().toISOString()};db.messages.push(m);save();io.to('user:'+to).emit('message',m);res.json({message:m});});

app.get('/api/storage',auth,(req,res)=>{const own=userStorageFiles(req.user.id).files;const used=own.reduce((n,f)=>n+f.size,0);res.json({files:own.map(f=>({name:f.url.split('/').pop()||'File',url:f.url,size:f.size})),used,limit:userStorageLimit(req.user),free:500*1024*1024,purchased:Math.max(0,Number(req.user.purchasedStorageBytes)||0),packs:db.storagePacks.filter(p=>p.active),requests:db.storageRequests.filter(r=>r.userId===req.user.id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))});});
app.post('/api/report',auth,(req,res)=>{const reason=clean(req.body.reason).slice(0,300);if(!reason)return res.status(400).json({error:'Reason required'});db.reports.push({id:id(),userId:req.user.id,reason,createdAt:new Date().toISOString()});save();res.json({ok:true});});

io.on('connection',socket=>{
 const uid=socket.handshake.session?.userId; if(!uid)return socket.disconnect(true); socket.join('user:'+uid);
 socket.on('call:offer',data=>{if(data?.to&&!blocked(uid,data.to)){const caller=db.users.find(u=>u.id===uid);if(db.users.some(u=>u.id===data.to))io.to('user:'+data.to).emit('call:incoming',{from:uid,name:caller?.name||'HYPER contact',avatar:caller?.avatar||'',offer:data.offer,video:!!data.video});}});
 socket.on('call:answer',data=>{if(data?.to&&!blocked(uid,data.to))io.to('user:'+data.to).emit('call:answer',{from:uid,answer:data.answer});});
 socket.on('call:ice',data=>{if(data?.to&&!blocked(uid,data.to))io.to('user:'+data.to).emit('call:ice',{from:uid,candidate:data.candidate});});
 socket.on('call:end',data=>{if(data?.to)io.to('user:'+data.to).emit('call:end',{from:uid});});
});
app.use((err,req,res,next)=>{console.error(err);res.status(400).json({error:err.message||'Request failed'});});
server.listen(PORT,'0.0.0.0',()=>console.log('HYPER running on '+PORT));
