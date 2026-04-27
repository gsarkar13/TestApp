package com.locationshare.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.View
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationServices
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.GoogleMap
import com.google.android.gms.maps.OnMapReadyCallback
import com.google.android.gms.maps.SupportMapFragment
import com.google.android.gms.maps.model.LatLng
import com.google.android.material.snackbar.Snackbar
import com.locationshare.app.databinding.ActivityMainBinding
import com.locationshare.app.service.LocationSharingService
import com.locationshare.app.ui.ShareSetupBottomSheet

class MainActivity : AppCompatActivity(), OnMapReadyCallback {

    private lateinit var binding: ActivityMainBinding
    private lateinit var fusedLocationClient: FusedLocationProviderClient
    private var googleMap: GoogleMap? = null

    private val locationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { permissions ->
        val fineGranted = permissions[Manifest.permission.ACCESS_FINE_LOCATION] == true
        val coarseGranted = permissions[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        if (fineGranted || coarseGranted) {
            enableMapLocation()
            moveToCurrentLocation()
        } else {
            Snackbar.make(binding.root, R.string.permission_denied, Snackbar.LENGTH_LONG).show()
        }
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* proceed regardless */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this)

        val mapFragment = supportFragmentManager.findFragmentById(R.id.map) as SupportMapFragment
        mapFragment.getMapAsync(this)

        binding.fabShare.setOnClickListener {
            if (hasLocationPermission()) {
                ShareSetupBottomSheet.newInstance().show(supportFragmentManager, ShareSetupBottomSheet.TAG)
            } else {
                requestLocationPermissions()
            }
        }

        binding.bannerActiveShare.setOnClickListener {
            val shareId = getActiveShareId()
            val expiresAt = getActiveShareExpiresAt()
            if (shareId != null) {
                val intent = Intent(this, ActiveShareActivity::class.java).apply {
                    putExtra(ActiveShareActivity.EXTRA_SHARE_ID, shareId)
                    putExtra(ActiveShareActivity.EXTRA_EXPIRES_AT, expiresAt)
                }
                startActivity(intent)
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        updateActiveSharingBanner()
    }

    private fun updateActiveSharingBanner() {
        val shareId = getActiveShareId()
        val expiresAt = getActiveShareExpiresAt()
        val isActive = shareId != null && expiresAt > System.currentTimeMillis()
        binding.bannerActiveShare.visibility = if (isActive) View.VISIBLE else View.GONE
    }

    private fun getActiveShareId(): String? {
        return getSharedPreferences("location_share_prefs", MODE_PRIVATE)
            .getString("active_share_id", null)
    }

    private fun getActiveShareExpiresAt(): Long {
        return getSharedPreferences("location_share_prefs", MODE_PRIVATE)
            .getLong("active_expires_at", 0L)
    }

    override fun onMapReady(map: GoogleMap) {
        googleMap = map
        map.uiSettings.isMyLocationButtonEnabled = true
        map.uiSettings.isZoomControlsEnabled = true

        if (hasLocationPermission()) {
            enableMapLocation()
            moveToCurrentLocation()
        } else {
            requestLocationPermissions()
        }
    }

    @Suppress("MissingPermission")
    private fun enableMapLocation() {
        googleMap?.isMyLocationEnabled = true
    }

    @Suppress("MissingPermission")
    private fun moveToCurrentLocation() {
        fusedLocationClient.lastLocation.addOnSuccessListener { location ->
            location ?: return@addOnSuccessListener
            val latLng = LatLng(location.latitude, location.longitude)
            googleMap?.animateCamera(CameraUpdateFactory.newLatLngZoom(latLng, 15f))
        }
    }

    private fun hasLocationPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) ==
                PackageManager.PERMISSION_GRANTED

    private fun requestLocationPermissions() {
        locationPermissionLauncher.launch(
            arrayOf(
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            )
        )
    }
}
