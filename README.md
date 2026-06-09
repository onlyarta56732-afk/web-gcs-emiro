# 🛸 GCS-EMIRO (Web-based Ground Control Station)

[![Status: Active](https://img.shields.io/badge/Status-Active-brightgreen.svg)]()
[![React](https://img.shields.io/badge/React-18-blue.svg)](https://reactjs.org/)
[![Vite](https://img.shields.io/badge/Vite-5-purple.svg)](https://vitejs.dev/)
[![Electron](https://img.shields.io/badge/Electron-Desktop-black.svg)](https://www.electronjs.org/)
[![ROS](https://img.shields.io/badge/ROS-Integration-orange.svg)](https://www.ros.org/)

**GCS-EMIRO** is a modern, high-performance, and robust Ground Control Station built for drones and robotics running on Jetson / ROS ecosystems. It is designed to run seamlessly in the browser or entirely seamlessly as a standalone desktop application via Electron.

---

## ✨ Features & Current Progress

We have actively updated the GCS-EMIRO up to this stage with the following major implementations:

### 📹 1. FPV Video Feed & Multi-Camera System
- **Optimized Native MJPEG Stream:** Switched from JS-Canvas polling to native `<img>` streams, drastically reducing CPU usage and eliminating stream stutter.
- **Hardware Optimized:** Tuned explicitly for Jetson boards (SD Resolution 640x480 @ 30FPS) to prevent TCP Buffer Bloat and connection freezes.
- **Simultaneous Multi-Recording:** One-click Record logic automatically initializes offscreen canvases to record **all active cameras concurrently** into high-quality `.webm` files.
- **Simultaneous Multi-Snapshot:** Snap pictures across **all active streams synchronously** and download them dynamically as `.jpg`.
- **Socket Garbage Collection:** Implemented strict socket teardown on component unmount and refresh to fix the infamous "3-minute freeze" bug.

### 🚁 2. Flight Data & Instruments
- **Heads-Up Display (HUD):** Advanced Attitude Indicator for precise roll/pitch visualizations.
- **Combined Flight Display:** Synthesizes multiple telemetry endpoints logically (Altitude, Heading, Speed, GPS Sats).
- **Tabbed Data Display:** Compact and dynamic layout for sorting heavy tabular telemetry statistics.

### 🗺️ 3. Mission & Map Navigation
- **Offline Map Support:** Built-in dual-layer offline tile caching (`OfflineMapManager.js`) enabling field operations without internet.
- **Map View & Downloads:** Interactive map components supporting mission planning and local tile downloading modalities.

### 🕹️ 4. Control Panels & Integrated Terminal
- **Flight Mode & Arming:** Secure graphical interfaces for drone state transitions (Arm/Disarm, Flight Mode configurations).
- **Servo & Gimbal Control:** Real-time slider and button mapping to ROS endpoints.
- **Emergency Stop:** Immediate kill-switch bindings for safety.
- **Bottom Terminal Panel:** Full integrated SSH terminal (`ssh-server.js`) wrapped into the UI for instant backend monitoring and OS-level debugging.

### 💻 5. Architecture
- **Desktop Wrapper:** Ships with `electron-main.cjs`, completely neutralizing browser sandbox limitations, removing default OS menus, and providing native fullscreen windows.
- **Responsive UI/UX:** Flex-wrapped controls, clean dark CSS modules, and custom Settings sidebar for an uninterrupted command experience.

---

## 🚀 Petunjuk Instalasi & Build (Semua OS)

Fitur GCS-EMIRO didesain untuk berjalan secara cross-platform (bisa diinstal di komputer/laptop OS mana saja) baik itu Linux, Windows, maupun macOS.

### 📝 Prasyarat Dasar (Semua OS)
Pastikan Anda sudah menginstal di komputer tujuan:
- **Node.js** (Minimal v18.x, sangat direkomendasikan versi terbaru v20+)
- **Git** (Opsional, jika ingin mengunduh script via git clone)

### 💻 1. Persiapan Workspace / Development
Buka aplikasi terminal (Linux/macOS) atau CMD/PowerShell (Windows), lalu masuk ke dalam direktori aplikasi:
```bash
# Clone reponya (Jika belum ada)
git clone <url-repo-gcs>
cd GCS-EMIRO/web-gcs

# Install seluruh modul integrasi dan library
npm install
```

### 🏃‍♂️ 2. Menjalankan Aplikasi Secara Langsung (Development)
Pilih salah satu metode untuk mulai menguji aplikasi:

- **Mode Web (Browser App):**
  ```bash
  npm run dev
  ```
  *(Silakan buka browser web Anda dan navigasikan ke `http://localhost:3000`)*

- **Mode Desktop (Electron App):**
  ```bash
  npm run electron:dev
  ```
  *(Akan memunculkan UI aplikasi GCS secara penuh layaknya aplikasi native dan mengaktifkan SSH backend secara otomatis)*

### 📦 3. Compiling & Build Menjadi Installer (Aplikasi Utuh)
Untuk mendistribusikan GCS-EMIRO ke perangkat operator tanpa kewajiban meng-install Node.js/kodingan, Anda dapat mem-_build_ proyek ini menjadi Installer biner. 

**PENTING**: Karena aplikasi menggunakan *library native OS* (`node-pty` / shell SSH), proses build harus dilakukan persis di dalam OS tujuan secara langsung (Tidak bisa Cross-Compile).

- **🐧 Build untuk OS Linux (Ubuntu/Debian):**
  Buka terminal di mesin Linux asli dan jalankan:
  ```bash
  npm run electron:build
  ```
  *Output: Cek folder `release/` untuk menemukan file `.AppImage` (Portable) atau `.snap`.*

- **🪟 Build untuk OS Windows:**
  Buka PowerShell/CMD di komputer Windows asli dan jalankan:
  ```bash
  npm run electron:build:win
  ```
  *Output: Cek folder `release/` untuk menemukan installer berformat Windows Installers `.exe`.*

- **🍏 Build untuk OS macOS:**
  Jalankan terminal di laptop MacBook/Mac Anda:
  ```bash
  npm run electron:build
  ```
  *Output: Hasil installer akan berupa aplikasi OS X `.dmg` / `.app` di folder `release/`.*

> **⚠️ Peringatan ROS Bridge (Robot Companion):**
> Aplikasi Frontend ini tidak akan bisa menerima data telemetri jika *companion computer* jetson drone (`web-gcs-jetson`) belum disiapkan dengan `rosbridge_server`. Selalu nyalakan node dengan `roslaunch web_gcs_jetson web_gcs.launch` pada drone sebelum *connect*.

---

## 📄 License & Copyright

**Copyright &copy; 2024-2026 GCS-EMIRO Project.**  
*All Rights Reserved.*

Codebase actively maintained and tailored for optimized Edge-AI & ROS-based drone communications.
