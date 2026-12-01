package com.hyper.app.ads

import android.app.Activity
import android.content.Context
import com.google.android.gms.ads.AdError
import com.google.android.gms.ads.FullScreenContentCallback
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.rewarded.RewardedAd
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback

/**
 * Opt-in Rewarded Ad manager for creator perks or bonus features.
 */
object HyperRewardedAdManager {
    private var rewardedAd: RewardedAd? = null

    fun preload(context: Context) {
        val config = HyperAdRepository.config.value
        val unitId = config.resolveAdUnitId("android_rewarded")
        if (unitId.isEmpty() || rewardedAd != null) return

        RewardedAd.load(
            context,
            unitId,
            HyperAdRepository.buildAdRequest(config),
            object : RewardedAdLoadCallback() {
                override fun onAdLoaded(ad: RewardedAd) {
                    rewardedAd = ad
                }

                override fun onAdFailedToLoad(error: LoadAdError) {
                    rewardedAd = null
                }
            }
        )
    }

    fun showOptInRewarded(
        activity: Activity,
        onRewardEarned: (amount: Int, type: String) -> Unit,
        onClosedOrUnavailable: () -> Unit,
    ) {
        val config = HyperAdRepository.config.value
        if (config.resolveAdUnitId("android_rewarded").isEmpty()) {
            onClosedOrUnavailable()
            return
        }
        val ad = rewardedAd
        if (ad == null) {
            preload(activity.applicationContext)
            onClosedOrUnavailable()
            return
        }

        ad.fullScreenContentCallback = object : FullScreenContentCallback() {
            override fun onAdDismissedFullScreenContent() {
                rewardedAd = null
                preload(activity.applicationContext)
                onClosedOrUnavailable()
            }

            override fun onAdFailedToShowFullScreenContent(error: AdError) {
                rewardedAd = null
                onClosedOrUnavailable()
            }
        }

        ad.show(activity) { rewardItem ->
            onRewardEarned(rewardItem.amount, rewardItem.type)
        }
    }
}
