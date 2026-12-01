package com.hyper.app.ads

import android.app.Activity
import android.content.Context
import com.google.android.gms.ads.AdError
import com.google.android.gms.ads.FullScreenContentCallback
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.interstitial.InterstitialAd
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback

/**
 * Interstitial Ad manager triggered ONLY at natural screen transitions
 * with a strict minimum cooldown so video playback & navigation stay responsive.
 */
object HyperInterstitialAdManager {
    private var interstitialAd: InterstitialAd? = null
    private var lastShownAtMs: Long = 0L
    private const val MIN_COOLDOWN_MS = 180_000L // 3 minutes

    fun preload(context: Context) {
        val config = HyperAdRepository.config.value
        val unitId = config.resolveAdUnitId("android_interstitial")
        if (unitId.isEmpty() || interstitialAd != null) return

        InterstitialAd.load(
            context,
            unitId,
            HyperAdRepository.buildAdRequest(config),
            object : InterstitialAdLoadCallback() {
                override fun onAdLoaded(ad: InterstitialAd) {
                    interstitialAd = ad
                }

                override fun onAdFailedToLoad(error: LoadAdError) {
                    interstitialAd = null
                }
            }
        )
    }

    fun showIfReady(activity: Activity, onContinue: () -> Unit) {
        val config = HyperAdRepository.config.value
        val unitId = config.resolveAdUnitId("android_interstitial")
        val now = System.currentTimeMillis()

        if (unitId.isEmpty() || now - lastShownAtMs < MIN_COOLDOWN_MS) {
            onContinue()
            return
        }

        val ad = interstitialAd
        if (ad == null) {
            preload(activity.applicationContext)
            onContinue()
            return
        }

        ad.fullScreenContentCallback = object : FullScreenContentCallback() {
            override fun onAdDismissedFullScreenContent() {
                interstitialAd = null
                lastShownAtMs = System.currentTimeMillis()
                preload(activity.applicationContext)
                onContinue()
            }

            override fun onAdFailedToShowFullScreenContent(adError: AdError) {
                interstitialAd = null
                onContinue()
            }
        }
        ad.show(activity)
    }
}
