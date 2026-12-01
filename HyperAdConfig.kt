package com.hyper.app.ads

import android.app.Activity
import android.content.Context
import android.os.Bundle
import com.google.ads.mediation.admob.AdMobAdapter
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.MobileAds
import com.google.android.ump.ConsentInformation
import com.google.android.ump.ConsentRequestParameters
import com.google.android.ump.UserMessagingPlatform
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class HyperAndroidAdSlot(
    val slotKey: String,
    val label: String,
    val format: String,
    val placement: String,
    val enabled: Boolean,
    val adUnitId: String,
    val priority: Int,
)

data class HyperAndroidAdConfig(
    val adsMasterEnabled: Boolean = true,
    val showPlaceholders: Boolean = true,
    val admobEnabled: Boolean = false,
    val admobAppId: String = "",
    val approvalStatus: String = "pending_approval",
    val testMode: Boolean = true,
    val personalizedAdsDefault: Boolean = false,
    val consentRequired: Boolean = true,
    val canLoadRealAdMob: Boolean = false,
    val slots: Map<String, HyperAndroidAdSlot> = emptyMap(),
) {
    fun getSlot(slotKey: String): HyperAndroidAdSlot? = slots[slotKey]

    fun resolveAdUnitId(slotKey: String): String {
        if (!adsMasterEnabled || !admobEnabled || !canLoadRealAdMob) return ""
        val slot = slots[slotKey] ?: return ""
        if (!slot.enabled) return ""
        if (testMode) {
            return when (slotKey) {
                "android_banner" -> "ca-app-pub-3940256099942544/6300978111"
                "android_native" -> "ca-app-pub-3940256099942544/2247696110"
                "android_interstitial" -> "ca-app-pub-3940256099942544/1033173712"
                "android_rewarded" -> "ca-app-pub-3940256099942544/5224354917"
                else -> ""
            }
        }
        return slot.adUnitId.trim()
    }

    fun shouldRenderPlaceholder(slotKey: String): Boolean {
        if (!adsMasterEnabled || !showPlaceholders) return false
        val slot = slots[slotKey] ?: return false
        if (!slot.enabled) return false
        return resolveAdUnitId(slotKey).isEmpty()
    }
}

object HyperAdRepository {
    private val _config = MutableStateFlow(HyperAndroidAdConfig())
    val config: StateFlow<HyperAndroidAdConfig> = _config.asStateFlow()

    @Volatile
    private var mobileAdsInitialized = false

    suspend fun refreshFromBackend(baseUrl: String): HyperAndroidAdConfig = withContext(Dispatchers.IO) {
        val cleanBase = baseUrl.trimEnd('/')
        val conn = (URL("$cleanBase/api/ads/android-config").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 8000
            readTimeout = 8000
            setRequestProperty("Accept", "application/json")
        }
        try {
            val code = conn.responseCode
            if (code !in 200..299) {
                return@withContext _config.value
            }
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            val slotsArr = json.optJSONArray("slots")
            val slotMap = mutableMapOf<String, HyperAndroidAdSlot>()
            if (slotsArr != null) {
                for (i in 0 until slotsArr.length()) {
                    val s = slotsArr.optJSONObject(i) ?: continue
                    val key = s.optString("slotKey", "")
                    if (key.isBlank()) continue
                    slotMap[key] = HyperAndroidAdSlot(
                        slotKey = key,
                        label = s.optString("label", key),
                        format = s.optString("format", "banner"),
                        placement = s.optString("placement", ""),
                        enabled = s.optBoolean("enabled", true),
                        adUnitId = s.optString("productionUnitId", s.optString("adUnitId", "")),
                        priority = s.optInt("priority", 10),
                    )
                }
            } else {
                val slotsObj = json.optJSONObject("slots")
                if (slotsObj != null) {
                    val keys = slotsObj.keys()
                    while (keys.hasNext()) {
                        val key = keys.next()
                        val s = slotsObj.optJSONObject(key) ?: continue
                        slotMap[key] = HyperAndroidAdSlot(
                            slotKey = s.optString("slotKey", key),
                            label = s.optString("label", key),
                            format = s.optString("format", "banner"),
                            placement = s.optString("placement", ""),
                            enabled = s.optBoolean("enabled", true),
                            adUnitId = s.optString("productionUnitId", s.optString("adUnitId", "")),
                            priority = s.optInt("priority", 10),
                        )
                    }
                }
            }
            val parsed = HyperAndroidAdConfig(
                adsMasterEnabled = json.optBoolean("adsMasterEnabled", true),
                showPlaceholders = json.optBoolean("showPlaceholders", true),
                admobEnabled = json.optBoolean("admobEnabled", false),
                admobAppId = json.optString("admobAppId", ""),
                approvalStatus = json.optString("approvalStatus", "pending_approval"),
                testMode = json.optBoolean("testMode", true),
                personalizedAdsDefault = json.optBoolean("personalizedAdsDefault", false),
                consentRequired = json.optBoolean("consentRequired", true),
                canLoadRealAdMob = json.optBoolean("canLoadRealAdMob", false),
                slots = slotMap,
            )
            _config.value = parsed
            parsed
        } catch (_: Exception) {
            _config.value
        } finally {
            conn.disconnect()
        }
    }

    /**
     * Initializes Google Mobile Ads SDK ONLY after backend approval + AdMob enablement,
     * and gathers UMP Consent when required. Before approval, NO AdMob network call happens.
     */
    fun initializeIfPermitted(activity: Activity, onReady: (Boolean) -> Unit = {}) {
        val cfg = _config.value
        if (!cfg.adsMasterEnabled || !cfg.admobEnabled || !cfg.canLoadRealAdMob) {
            onReady(false)
            return
        }

        if (!cfg.consentRequired) {
            initMobileAdsOnce(activity.applicationContext)
            onReady(true)
            return
        }

        val params = ConsentRequestParameters.Builder().build()
        val consentInfo: ConsentInformation = UserMessagingPlatform.getConsentInformation(activity)
        consentInfo.requestConsentInfoUpdate(
            activity,
            params,
            {
                UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity) {
                    if (consentInfo.canRequestAds()) {
                        initMobileAdsOnce(activity.applicationContext)
                        onReady(true)
                    } else {
                        onReady(false)
                    }
                }
            },
            {
                if (consentInfo.canRequestAds()) {
                    initMobileAdsOnce(activity.applicationContext)
                    onReady(true)
                } else {
                    onReady(false)
                }
            }
        )
    }

    private fun initMobileAdsOnce(context: Context) {
        if (mobileAdsInitialized) return
        synchronized(this) {
            if (!mobileAdsInitialized) {
                MobileAds.initialize(context) {}
                mobileAdsInitialized = true
            }
        }
    }

    fun buildAdRequest(config: HyperAndroidAdConfig): AdRequest {
        val builder = AdRequest.Builder()
        if (!config.personalizedAdsDefault) {
            val extras = Bundle().apply { putString("npa", "1") }
            builder.addNetworkExtrasBundle(AdMobAdapter::class.java, extras)
        }
        return builder.build()
    }
}
