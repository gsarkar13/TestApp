package com.locationshare.app.repository

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.locationshare.app.model.LocationShare
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import java.util.UUID

class LocationRepository {

    private val auth = FirebaseAuth.getInstance()
    private val firestore = FirebaseFirestore.getInstance()
    private val sharesCollection = firestore.collection("location_shares")

    companion object {
        // Replace with your Firebase Hosting URL after deploying
        private const val WEB_BASE_URL = "https://YOUR_PROJECT_ID.web.app/share"
    }

    private suspend fun ensureSignedIn() {
        if (auth.currentUser == null) {
            auth.signInAnonymously().await()
        }
    }

    suspend fun createShare(durationMs: Long, sharerName: String): String {
        ensureSignedIn()
        val shareId = UUID.randomUUID().toString()
        val now = System.currentTimeMillis()
        val share = LocationShare(
            shareId = shareId,
            expiresAt = now + durationMs,
            isActive = true,
            sharerName = sharerName,
            timestamp = now
        )
        sharesCollection.document(shareId).set(share.toMap()).await()
        return shareId
    }

    suspend fun updateLocation(shareId: String, lat: Double, lng: Double, accuracy: Float) {
        val update = mapOf(
            "latitude" to lat,
            "longitude" to lng,
            "accuracy" to accuracy,
            "timestamp" to System.currentTimeMillis()
        )
        sharesCollection.document(shareId).update(update).await()
    }

    suspend fun deactivateShare(shareId: String) {
        sharesCollection.document(shareId).update("isActive", false).await()
    }

    fun observeShare(shareId: String): Flow<LocationShare?> = callbackFlow {
        val listener = sharesCollection.document(shareId).addSnapshotListener { snapshot, error ->
            if (error != null || snapshot == null || !snapshot.exists()) {
                trySend(null)
                return@addSnapshotListener
            }
            @Suppress("UNCHECKED_CAST")
            val data = snapshot.data as? Map<String, Any> ?: return@addSnapshotListener
            trySend(LocationShare.fromMap(shareId, data))
        }
        awaitClose { listener.remove() }
    }

    fun getShareUrl(shareId: String): String = "$WEB_BASE_URL?id=$shareId"
}
