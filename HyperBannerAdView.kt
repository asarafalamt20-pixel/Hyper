package com.hyper.app.ads

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView

/**
 * Adaptive AdMob Banner slot for Home Top / Feeds / Player Bottom.
 * Collapses completely (0.dp) when slot or master ads are disabled.
 * Shows clean "Sponsored Advertisement" placeholder prior to Google approval / Ad Unit IDs.
 */
@Composable
fun HyperBannerAdView(
    slotKey: String = "android_banner",
    modifier: Modifier = Modifier,
) {
    val config by HyperAdRepository.config.collectAsState()
    val slot = config.getSlot(slotKey)

    if (!config.adsMasterEnabled || slot == null || !slot.enabled) {
        return
    }

    val unitId = config.resolveAdUnitId(slotKey)
    if (unitId.isEmpty()) {
        if (!config.showPlaceholders) return
        HyperAdPlaceholderCard(
            title = slot.label,
            subtitle = "${slot.placement} · Future-ready Google AdMob Banner",
            modifier = modifier
        )
        return
    }

    val screenWidthDp = LocalConfiguration.current.screenWidthDp
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp)
    ) {
        Text(
            text = "Sponsored Advertisement",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(bottom = 4.dp)
        )
        AndroidView(
            modifier = Modifier.fillMaxWidth(),
            factory = { context ->
                AdView(context).apply {
                    adUnitId = unitId
                    setAdSize(
                        AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(
                            context,
                            screenWidthDp.coerceAtLeast(320)
                        )
                    )
                    loadAd(HyperAdRepository.buildAdRequest(config))
                }
            },
            update = { adView ->
                if (adView.adUnitId != unitId) {
                    adView.adUnitId = unitId
                    adView.loadAd(HyperAdRepository.buildAdRequest(config))
                }
            }
        )
    }
}

@Composable
internal fun HyperAdPlaceholderCard(
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 68.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
            .border(
                width = 1.dp,
                color = MaterialTheme.colorScheme.outline.copy(alpha = 0.25f),
                shape = RoundedCornerShape(12.dp)
            )
            .padding(horizontal = 14.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = "Sponsored Advertisement",
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface
            )
            Text(
                text = "$title · $subtitle",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}
