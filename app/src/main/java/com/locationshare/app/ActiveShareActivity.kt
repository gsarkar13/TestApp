package com.locationshare.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.MenuItem
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.GoogleMap
import com.google.android.gms.maps.OnMapReadyCallback
import com.google.android.gms.maps.SupportMapFragment
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.Marker
import com.google.android.gms.maps.model.MarkerOptions
import com.locationshare.app.databinding.ActivityActiveShareBinding
import com.locationshare.app.repository.LocationRepository
import com.locationshare.app.service.LocationSharingService
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit

class ActiveShareActivity : AppCompatActivity(), OnMapReadyCallback {

    companion object {
        const val EXTRA_SHARE_ID = "extra_share_id"
        const val EXTRA_EXPIRES_AT = "extra_expires_at"
        const val EXTRA_SHARE_URL = "extra_share_url"
        private const val PREFS_NAME = "location_share_prefs"
    }

    private lateinit var binding: ActivityActiveShareBinding
    private val repository = LocationRepository()
    private var shareId: String = ""
    private var expiresAt: Long = 0L
    private var shareUrl: String = ""
    private var googleMap: GoogleMap? = null
    private var locationMarker: Marker? = null
    private val countdownHandler = Handler(Looper.getMainLooper())
    private var isStopping = false

    private val countdownRunnable = object : Runnable {
        override fun run() {
            updateCountdown()
            countdownHandler.postDelayed(this, 1000L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityActiveShareBinding.inflate(layoutInflater)
        setContentView(binding.root)

        setSupportActionBar(binding.toolbar)
        supportActionBar?.setDisplayHomeAsUpEnabled(true)
        supportActionBar?.title = getString(R.string.active_share_title)

        shareId = intent.getStringExtra(EXTRA_SHARE_ID) ?: run { finish(); return }
        expiresAt = intent.getLongExtra(EXTRA_EXPIRES_AT, 0L)
        shareUrl = intent.getStringExtra(EXTRA_SHARE_URL) ?: repository.getShareUrl(shareId)

        // Persist active share info for the banner in MainActivity
        saveActiveSharePrefs()

        binding.tvShareUrl.text = shareUrl

        binding.btnCopyLink.setOnClickListener { copyLink() }
        binding.btnShare.setOnClickListener { shareLink() }
        binding.btnStopSharing.setOnClickListener { stopSharing() }

        val mapFragment = supportFragmentManager.findFragmentById(R.id.mapSmall) as SupportMapFragment
        mapFragment.getMapAsync(this)

        observeLocation()
    }

    override fun onResume() {
        super.onResume()
        countdownHandler.post(countdownRunnable)
    }

    override fun onPause() {
        super.onPause()
        countdownHandler.removeCallbacks(countdownRunnable)
    }

    override fun onMapReady(map: GoogleMap) {
        googleMap = map
        map.uiSettings.isZoomControlsEnabled = true
    }

    private fun observeLocation() {
        lifecycleScope.launch {
            repository.observeShare(shareId).collect { share ->
                if (share == null) return@collect
                if (!share.isActive) {
                    if (!isStopping) finish()
                    return@collect
                }
                val latLng = LatLng(share.latitude, share.longitude)
                if (locationMarker == null) {
                    locationMarker = googleMap?.addMarker(
                        MarkerOptions().position(latLng).title(share.sharerName.ifEmpty { getString(R.string.your_location) })
                    )
                    googleMap?.moveCamera(CameraUpdateFactory.newLatLngZoom(latLng, 15f))
                } else {
                    locationMarker?.position = latLng
                }
            }
        }
    }

    private fun updateCountdown() {
        val remaining = maxOf(0L, expiresAt - System.currentTimeMillis())
        if (remaining == 0L) {
            binding.tvCountdown.text = getString(R.string.sharing_expired)
            countdownHandler.removeCallbacks(countdownRunnable)
            return
        }
        val hours = TimeUnit.MILLISECONDS.toHours(remaining)
        val minutes = TimeUnit.MILLISECONDS.toMinutes(remaining) % 60
        val seconds = TimeUnit.MILLISECONDS.toSeconds(remaining) % 60
        binding.tvCountdown.text = if (hours > 0) {
            getString(R.string.time_remaining_hms, hours, minutes, seconds)
        } else {
            getString(R.string.time_remaining_ms, minutes, seconds)
        }
    }

    private fun copyLink() {
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText("Location Share Link", shareUrl))
        Toast.makeText(this, R.string.link_copied, Toast.LENGTH_SHORT).show()
    }

    private fun shareLink() {
        val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, shareUrl)
            putExtra(Intent.EXTRA_SUBJECT, getString(R.string.share_subject))
        }
        startActivity(Intent.createChooser(sendIntent, getString(R.string.share_via)))
    }

    private fun stopSharing() {
        isStopping = true
        lifecycleScope.launch {
            runCatching { repository.deactivateShare(shareId) }
            val stopIntent = Intent(this@ActiveShareActivity, LocationSharingService::class.java).apply {
                action = LocationSharingService.ACTION_STOP
            }
            startService(stopIntent)
            clearActiveSharePrefs()
            finish()
        }
    }

    private fun saveActiveSharePrefs() {
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit()
            .putString("active_share_id", shareId)
            .putLong("active_expires_at", expiresAt)
            .apply()
    }

    private fun clearActiveSharePrefs() {
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit()
            .remove("active_share_id")
            .remove("active_expires_at")
            .apply()
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        if (item.itemId == android.R.id.home) {
            onBackPressedDispatcher.onBackPressed()
            return true
        }
        return super.onOptionsItemSelected(item)
    }
}
