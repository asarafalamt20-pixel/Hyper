package com.hyper.app.ads

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.google.android.gms.ads.AdLoader
import com.google.android.gms.ads.nativead.NativeAd
import com.google.android.gms.ads.nativead.NativeAdOptions

/**
 * In-feed AdMob Native Ad slot for HYPER Android feeds.
 * Clearly labeled "Sponsored Advertisement" and never reloads unless unit ID changes.
 */
@Composable
fun HyperNativeAdView(
    slotKey: String = "android_native",
    modifier: Modifier = Modifier,
) {
    val config by HyperAdRepository.config.collectAsState()
    val slot = config.getSlot(slotKey)
    val context = LocalContext.current
    var loadedNativeAd by remember(slotKey) { mutableStateOf<NativeAd?>(null) }

    if (!config.adsMasterEnabled || slot == null || !slot.enabled) {
        return
    }

    val unitId = config.resolveAdUnitId(slotKey)
    if (unitId.isEmpty()) {
        if (!config.showPlaceholders) return
        HyperAdPlaceholderCard(
            title = slot.label,
            subtitle = "In-feed Google AdMob Native Advertisement space",
            modifier = modifier
        )
        return
    }

    DisposableEffect(unitId) {
        val loader = AdLoader.Builder(context, unitId)
            .forNativeAd { nativeAd ->
                loadedNativeAd?.destroy()
                loadedNativeAd = nativeAd
            }
            .withNativeAdOptions(
                NativeAdOptions.Builder()
                    .setRequestMultipleImages(false)
                    .build()
            )
            .build()
        loader.loadAd(HyperAdRepository.buildAdRequest(config))

        onDispose {
            loadedNativeAd?.destroy()
            loadedNativeAd = null
        }
    }

    val ad = loadedNativeAd ?: return
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(
                1.dp,
                MaterialTheme.colorScheme.outline.copy(alpha = 0.25f),
                RoundedCornerShape(14.dp)
            )
            .padding(14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = "Sponsored Advertisement",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.SemiBold
            )
            ad.advertiser?.let {
                Text(
                    text = it,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
        Spacer(modifier = Modifier.height(6.dp))
        ad.headline?.let {
            Text(
                text = it,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold
            )
        }
        ad.body?.let {
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = it,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        ad.callToAction?.let { cta ->
            Spacer(modifier = Modifier.height(10.dp))
            Button(
                onClick = { ad.recordImpression(android.os.Bundle()) },
                shape = RoundedCornerShape(10.dp)
            ) {
                Text(text = cta)
            }
        }
    }
}
