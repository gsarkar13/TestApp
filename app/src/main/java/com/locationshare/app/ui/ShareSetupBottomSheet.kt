package com.locationshare.app.ui

import android.content.Intent
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import com.google.android.material.bottomsheet.BottomSheetDialogFragment
import com.google.android.material.chip.Chip
import com.locationshare.app.ActiveShareActivity
import com.locationshare.app.R
import com.locationshare.app.databinding.BottomSheetShareSetupBinding
import com.locationshare.app.repository.LocationRepository
import com.locationshare.app.service.LocationSharingService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

class ShareSetupBottomSheet : BottomSheetDialogFragment() {

    private var _binding: BottomSheetShareSetupBinding? = null
    private val binding get() = _binding!!
    private val repository = LocationRepository()

    private val durationOptions = listOf(
        Pair("15 min", TimeUnit.MINUTES.toMillis(15)),
        Pair("30 min", TimeUnit.MINUTES.toMillis(30)),
        Pair("1 hour", TimeUnit.HOURS.toMillis(1)),
        Pair("2 hours", TimeUnit.HOURS.toMillis(2)),
        Pair("4 hours", TimeUnit.HOURS.toMillis(4)),
        Pair("8 hours", TimeUnit.HOURS.toMillis(8))
    )

    private var selectedDurationMs: Long = TimeUnit.MINUTES.toMillis(15)

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = BottomSheetShareSetupBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        setupDurationChips()
        binding.btnStartSharing.setOnClickListener { startSharing() }
    }

    private fun setupDurationChips() {
        durationOptions.forEach { (label, durationMs) ->
            val chip = Chip(requireContext()).apply {
                text = label
                isCheckable = true
                isChecked = durationMs == selectedDurationMs
                setOnCheckedChangeListener { _, isChecked ->
                    if (isChecked) selectedDurationMs = durationMs
                }
            }
            binding.chipGroupDuration.addView(chip)
        }
        // Select first chip by default
        (binding.chipGroupDuration.getChildAt(0) as? Chip)?.isChecked = true
    }

    private fun startSharing() {
        binding.btnStartSharing.isEnabled = false
        binding.progressBar.visibility = View.VISIBLE
        val name = binding.etDisplayName.text?.toString()?.trim() ?: ""

        CoroutineScope(Dispatchers.Main).launch {
            try {
                val shareId = withContext(Dispatchers.IO) {
                    repository.createShare(selectedDurationMs, name)
                }
                val expiresAt = System.currentTimeMillis() + selectedDurationMs

                // Start foreground service
                val serviceIntent = Intent(requireContext(), LocationSharingService::class.java).apply {
                    putExtra(LocationSharingService.EXTRA_SHARE_ID, shareId)
                    putExtra(LocationSharingService.EXTRA_EXPIRES_AT, expiresAt)
                }
                requireContext().startForegroundService(serviceIntent)

                // Open active share screen
                val activityIntent = Intent(requireContext(), ActiveShareActivity::class.java).apply {
                    putExtra(ActiveShareActivity.EXTRA_SHARE_ID, shareId)
                    putExtra(ActiveShareActivity.EXTRA_EXPIRES_AT, expiresAt)
                    putExtra(ActiveShareActivity.EXTRA_SHARE_URL, repository.getShareUrl(shareId))
                }
                startActivity(activityIntent)
                dismiss()
            } catch (e: Exception) {
                Toast.makeText(requireContext(), getString(R.string.error_start_sharing), Toast.LENGTH_SHORT).show()
                binding.btnStartSharing.isEnabled = true
                binding.progressBar.visibility = View.GONE
            }
        }
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }

    companion object {
        const val TAG = "ShareSetupBottomSheet"
        fun newInstance() = ShareSetupBottomSheet()
    }
}
