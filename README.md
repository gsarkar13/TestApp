# LocationShare — Android App

Share your real-time GPS location with anyone via a shareable browser link. The recipient sees your position on Google Maps, updating live every ~10 seconds, for a duration you choose (15 min to 8 hours).

---

## Features

- **Live location sharing** — foreground service keeps GPS running while you move
- **Preset durations** — 15 min · 30 min · 1 hr · 2 hr · 4 hr · 8 hr
- **Shareable browser link** — no app needed for the recipient
- **Real-time web viewer** — Firebase Firestore + Google Maps JS API
- **Countdown timer** — shown both in the app and the web viewer
- **Stop early** — tap "Stop Sharing" any time
- **Auto-expiry** — sharing stops automatically when the timer runs out

---

## Setup

### 1. Firebase Project

1. Go to [console.firebase.google.com](https://console.firebase.google.com) and create a project.
2. Add an **Android app** with package name `com.locationshare.app`.
3. Download `google-services.json` and replace the placeholder file at the project root.
4. Enable **Anonymous Authentication** (Authentication → Sign-in method).
5. Create a **Firestore Database** (Firestore Database → Create database → Production mode).
6. Apply these Firestore security rules:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /location_shares/{shareId} {
      allow read: if true;
      allow create, update: if request.auth != null;
    }
  }
}
```

### 2. Google Maps API Key

1. Go to [Google Cloud Console](https://console.cloud.google.com) → APIs & Services → Credentials.
2. Create an API key and enable:
   - **Maps SDK for Android**
   - **Maps JavaScript API**
3. In `app/src/main/AndroidManifest.xml`, replace `YOUR_MAPS_API_KEY` with your key.
4. In `web/public/share.html`, replace `YOUR_MAPS_API_KEY` with your key.

### 3. Web Viewer — Firebase Hosting

1. Update `web/public/share.html`: fill in your Firebase project config in the `firebaseConfig` object.
2. Update `.firebaserc`: replace `YOUR_FIREBASE_PROJECT_ID` with your project ID.
3. Also update `LocationRepository.kt`: replace `YOUR_PROJECT_ID` in `WEB_BASE_URL`.
4. Install Firebase CLI: `npm install -g firebase-tools`
5. Deploy: `firebase deploy --only hosting`

Your shareable links will be:
```
https://YOUR_PROJECT_ID.web.app/share?id=<shareId>
```

### 4. Build the App

```bash
./gradlew assembleDebug
# Install on device:
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

---

## Project Structure

```
app/src/main/java/com/locationshare/app/
├── MainActivity.kt              # Map + FAB + active-share banner
├── ActiveShareActivity.kt       # Countdown, link, stop button
├── ui/ShareSetupBottomSheet.kt  # Duration picker bottom sheet
├── service/LocationSharingService.kt  # Foreground service (GPS updates)
├── repository/LocationRepository.kt  # Firestore read/write
└── model/LocationShare.kt       # Data class

web/public/share.html            # Browser-based live location viewer
firebase.json                    # Firebase Hosting config
```

---

## How It Works

```
User taps "Share My Location"
  └─ Picks duration in bottom sheet
      └─ Firestore doc created (shareId)
          └─ LocationSharingService starts (foreground)
              └─ FusedLocationProvider → updates Firestore every 10 s
                  └─ Link sent to recipient
                      └─ share.html opens → onSnapshot() streams updates
                          └─ Marker moves on Google Maps in real time
```
