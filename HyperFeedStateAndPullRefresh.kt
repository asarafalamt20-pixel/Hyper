package com.hyper.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.hyper.app.ads.HyperAdRepository
import com.hyper.app.ads.HyperBannerAdView
import com.hyper.app.ads.HyperNativeAdView
import kotlinx.coroutines.launch

@Immutable
data class HyperVideoSummary(
    val id: String,
    val title: String,
    val channelName: String,
    val isPromoted: Boolean,
    val durationSeconds: Int,
)

enum class HyperTab {
    HOME,
    ALL,
    DISCOVER,
    SHORTS,
    SUBSCRIPTIONS,
    SEARCH,
    WATCH,
}

/**
 * Shared Playback Position Holder so ExoPlayer / Media3 does NOT restart
 * when user refreshes the feed, navigates Search -> Home, or switches Mini <-> Full Player.
 */
object HyperPlayerSessionHolder {
    var activeVideoId: String? = null
        private set
    var playbackPositionMs: Long = 0L
        private set
    var isPlaying: Boolean = false
        private set
    var isMiniPlayer: Boolean = false
        private set

    fun selectVideo(videoId: String, mini: Boolean) {
        if (activeVideoId != videoId) {
            activeVideoId = videoId
            playbackPositionMs = 0L
        }
        isMiniPlayer = mini
        isPlaying = true
    }

    fun updateProgress(positionMs: Long, playing: Boolean) {
        playbackPositionMs = positionMs.coerceAtLeast(0L)
        isPlaying = playing
    }

    fun setMiniMode(mini: Boolean) {
        isMiniPlayer = mini
    }
}

/**
 * Android Navigation & Home Feed screen demonstrating:
 * 1) Strict Home Top order: Home Top Ad -> Admin Promoted Video -> Normal Videos (+ Native Ad)
 * 2) YouTube-style Pull-to-Refresh preserving current tab & playback state + offline Retry
 * 3) Isolated Search screen with clean BackHandler return to Home clearing active search query
 * 4) State preservation via rememberSaveable across configuration/refresh events
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HyperMainFeedScaffold(
    backendBaseUrl: String,
    isNetworkAvailable: Boolean,
    onFetchFeed: suspend (HyperTab, String) -> List<HyperVideoSummary>,
    onOpenVideo: (HyperVideoSummary) -> Unit,
) {
    var activeTabName by rememberSaveable { mutableStateOf(HyperTab.HOME.name) }
    var searchQuery by rememberSaveable { mutableStateOf("") }
    var videos by remember { mutableStateOf<List<HyperVideoSummary>>(emptyList()) }
    var isRefreshing by remember { mutableStateOf(false) }
    var offlineError by remember { mutableStateOf<String?>(null) }
    var lastRefreshMs by remember { mutableLongStateOf(0L) }
    val scope = rememberCoroutineScope()

    val activeTab = remember(activeTabName) { HyperTab.valueOf(activeTabName) }

    fun navigateTo(tab: HyperTab, nextQuery: String = "") {
        if (activeTab == HyperTab.WATCH && tab != HyperTab.WATCH && HyperPlayerSessionHolder.activeVideoId != null) {
            HyperPlayerSessionHolder.setMiniMode(true)
        }
        if (tab != HyperTab.SEARCH) {
            searchQuery = ""
        } else {
            searchQuery = nextQuery
        }
        activeTabName = tab.name
    }

    // Search -> Home BackHandler: clears search query & opens clean Home Feed without changing playback
    BackHandler(enabled = activeTab == HyperTab.SEARCH) {
        navigateTo(HyperTab.HOME)
    }

    fun triggerRefresh() {
        if (!isNetworkAvailable) {
            offlineError = "No internet connection. Please check your network and retry."
            return
        }
        scope.launch {
            isRefreshing = true
            offlineError = null
            try {
                // Keep playback position & activeTab intact while pulling fresh data + Ad config
                HyperAdRepository.refreshFromBackend(backendBaseUrl)
                val updated = onFetchFeed(activeTab, searchQuery)
                // Enforce Promoted Videos right after Home Top Ad
                videos = if (activeTab == HyperTab.HOME) {
                    updated.sortedByDescending { it.isPromoted }
                } else {
                    updated
                }
                lastRefreshMs = System.currentTimeMillis()
            } catch (err: Exception) {
                offlineError = err.message ?: "Refresh failed. Tap Retry."
            } finally {
                isRefreshing = false
            }
        }
    }

    PullToRefreshBox(
        isRefreshing = isRefreshing,
        onRefresh = { triggerRefresh() },
        modifier = Modifier.fillMaxSize()
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            if (activeTab == HyperTab.SEARCH) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Search: $searchQuery",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    OutlinedButton(onClick = { navigateTo(HyperTab.HOME) }) {
                        Text("Back to Home")
                    }
                }
            }

            if (offlineError != null) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            text = offlineError ?: "",
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodyMedium
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Button(onClick = { triggerRefresh() }) {
                            Text("Retry")
                        }
                    }
                }
            }

            LazyColumn(
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Position #1 on Home Feed: Home Top AdMob Banner
                if (activeTab == HyperTab.HOME) {
                    item(key = "home_top_ad") {
                        HyperBannerAdView(slotKey = "android_banner")
                    }
                }

                itemsIndexed(videos, key = { _, v -> v.id }) { index, video ->
                    Column(modifier = Modifier.fillMaxWidth()) {
                        if (video.isPromoted) {
                            Text(
                                text = "Promoted Video",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                        Text(
                            text = video.title,
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(top = 2.dp)
                        )
                        Text(
                            text = video.channelName,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        OutlinedButton(
                            onClick = {
                                HyperPlayerSessionHolder.selectVideo(video.id, mini = false)
                                onOpenVideo(video)
                            },
                            modifier = Modifier.padding(top = 6.dp)
                        ) {
                            Text("Watch")
                        }

                        // Native Ad inserted cleanly between feed items without overlapping player
                        if (activeTab == HyperTab.HOME && index == 1) {
                            Spacer(modifier = Modifier.height(10.dp))
                            HyperNativeAdView(slotKey = "android_native")
                        }
                    }
                }
            }
        }
    }
}
