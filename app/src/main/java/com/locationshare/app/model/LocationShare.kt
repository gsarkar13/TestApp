package com.locationshare.app.model

data class LocationShare(
    val shareId: String = "",
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val accuracy: Float = 0f,
    val timestamp: Long = 0L,
    val expiresAt: Long = 0L,
    val isActive: Boolean = true,
    val sharerName: String = ""
) {
    fun toMap(): Map<String, Any> = mapOf(
        "latitude" to latitude,
        "longitude" to longitude,
        "accuracy" to accuracy,
        "timestamp" to timestamp,
        "expiresAt" to expiresAt,
        "isActive" to isActive,
        "sharerName" to sharerName
    )

    companion object {
        fun fromMap(shareId: String, map: Map<String, Any>): LocationShare = LocationShare(
            shareId = shareId,
            latitude = (map["latitude"] as? Double) ?: 0.0,
            longitude = (map["longitude"] as? Double) ?: 0.0,
            accuracy = ((map["accuracy"] as? Double)?.toFloat()) ?: 0f,
            timestamp = (map["timestamp"] as? Long) ?: 0L,
            expiresAt = (map["expiresAt"] as? Long) ?: 0L,
            isActive = (map["isActive"] as? Boolean) ?: false,
            sharerName = (map["sharerName"] as? String) ?: ""
        )
    }
}
