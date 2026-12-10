# Smart College Canteen System

A college mini-project prototype with student ordering, admin order management, pickup QR codes, camera QR scanning, UPI QR display and cash-on-collection.

## Requirements
- Node.js 18 or newer
- Internet connection for the QR camera library and Google Fonts (camera scanning requires HTTPS or localhost)

## Run on Windows
1. Extract `smart-college-canteen.zip`.
2. Open the extracted `smart-college-canteen` folder.
3. Click the folder address bar, type `cmd`, and press Enter.
4. Run these commands one by one:

```bash
npm install
npm start
```

5. Open this address in Chrome or Edge: `http://localhost:3000`

Do not run `cd` using a folder path until you have extracted the ZIP. If PowerShell is open in a different folder, use `cd "full-path-to-the-extracted-folder"`.

## Demo logins
- Student: enter any demo name and USN, for example `Varsha` and `1VI25CS408`.
- Admin username: `admin`
- Admin password: `admin123`

Change the admin password before using this outside a classroom demo. The sample login is for demonstration only.

## How to demonstrate
1. Open Student, enter name and USN.
2. Add menu items to the cart.
3. Choose UPI / Online or Cash on collection.
4. Place the order. The app generates a pickup QR code.
5. Open Admin and log in.
6. Click **Scan pickup QR** and allow camera access. Scan the student's pickup QR. If camera access is unavailable, enter the order ID manually.
7. Update the order status: Accepted → Preparing → Ready for Collection → Collected.
8. For UPI demo payments, admin should verify the payment in the merchant's UPI app/bank before changing payment status to Paid.

## Payment note
The UPI QR uses the merchant VPA in `.env` (or the demo placeholder `canteen@example`). Replace it with a UPI ID approved for the canteen. This prototype cannot verify UPI payments automatically. It must not display an order as paid merely because a student scanned the QR. For real online payments, integrate an approved payment gateway with server-side payment verification and signed webhooks. Cash on collection is available as the offline option.

## QR scanner note
Camera scanning works on `localhost` and secure HTTPS origins. If the camera does not open, allow camera permission in the browser or use the manual order-ID field.

## Data
Orders are stored in `data/db.json` for this classroom prototype. Back up this file before resetting the project. Do not use this JSON-file storage or demo authentication for a real college deployment; use a database, password hashing, role-based access and secure session settings.
