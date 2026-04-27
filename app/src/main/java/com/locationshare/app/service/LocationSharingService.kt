package com.locationshare.app.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.locationshare.app.ActiveShareActivity
import com.locationshare.app.R
import com.locationshare.app.repository.LocationRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit

class LocationSharingService : LifecycleService() {

    companion object {
        const val EXTRA_SHARE_ID = "extra_share_id"
        const val EXTRA_EXPIRES_AT = "extra_expires_at"
        const val ACTION_STOP = "action_stop_sharing"
        private const val CHANNEL_ID = "location_sharing_channel"
        private const val NOTIFICATION_ID = 1001
        private const val LOCATION_INTERVAL_MS = 10_000L
    }

    private lateinit var fusedLocationClient: FusedLocationProviderClient
    private val repository = LocationRepository()
    private var shareId: String = ""
    private var expiresAt: Long = 0L
    private var expiryJob: Job? = null

    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            val location = result.lastLocation ?: return
            lifecycleScope.launch {
                runCatching {
                    repository.updateLocation(
                        shareId,
                        location.latitude,
                        location.longitude,
                        location.accuracy
                    )
                }
                updateNotification()
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this)
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)

        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }

        shareId = intent?.getStringExtra(EXTRA_SHARE_ID) ?: run {
            stopSelf()
            return START_NOT_STICKY
        }
        expiresAt = intent.getLongExtra(EXTRA_EXPIRES_AT, 0L)

        startForeground(NOTIFICATION_ID, buildNotification())
        startLocationUpdates()
        scheduleExpiry()

        return START_STICKY
    }

    @Suppress("MissingPermission")
    private fun startLocationUpdates() {
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, LOCATION_INTERVAL_MS)
            .setMinUpdateIntervalMillis(LOCATION_INTERVAL_MS / 2)
            .build()

        fusedLocationClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
    }

    private fun scheduleExpiry() {
        expiryJob?.cancel()
        expiryJob = lifecycleScope.launch {
            val remaining = expiresAt - System.currentTimeMillis()
            if (remaining > 0) delay(remaining)
            runCatching { repository.deactivateShare(shareId) }
            stopSelf()
        }
    }

    private fun buildNotification(): Notification {
        val openIntent = Intent(this, ActiveShareActivity::class.java).apply {
            putExtra(ActiveShareActivity.EXTRA_SHARE_ID, shareId)
            putExtra(ActiveShareActivity.EXTRA_EXPIRES_AT, expiresAt)
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val openPendingIntent = PendingIntent.getActivity(
            this, 0, openIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(this, LocationSharingService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPendingIntent = PendingIntent.getService(
            this, 1, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(getString(R.string.notification_title))
            .setContentText(formatTimeRemaining())
            .setSmallIcon(R.drawable.ic_location_sharing)
            .setContentIntent(openPendingIntent)
            .addAction(0, getString(R.string.stop_sharing), stopPendingIntent)
            .setOngoing(true)
            .build()
    }

    private fun updateNotification() {
        val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(NOTIFICATION_ID, buildNotification())
    }

    private fun formatTimeRemaining(): String {
        val remainingMs = maxOf(0L, expiresAt - System.currentTimeMillis())
        val hours = TimeUnit.MILLISECONDS.toHours(remainingMs)
        val minutes = TimeUnit.MILLISECONDS.toMinutes(remainingMs) % 60
        val seconds = TimeUnit.MILLISECONDS.toSeconds(remainingMs) % 60
        return if (hours > 0) {
            getString(R.string.time_remaining_hms, hours, minutes, seconds)
        } else {
            getString(R.string.time_remaining_ms, minutes, seconds)
        }
    }

    private fun createNotificationChannel() {
        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.notification_channel_name),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = getString(R.string.notification_channel_desc)
        }
        (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
    }

    override fun onDestroy() {
        expiryJob?.cancel()
        fusedLocationClient.removeLocationUpdates(locationCallback)
        super.onDestroy()
    }
}
