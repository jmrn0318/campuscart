const express = require("express");
const cors = require("cors");
const path = require("path");

const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

const app = express();

// ========================================
// FIREBASE ADMIN
// ========================================

function loadServiceAccount() {
  // Vercel: galing sa Environment Variable
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    if (sa.private_key) {
      sa.private_key = sa.private_key.replace(/\\n/g, "\n");
    }
    return sa;
  }
  // Local lang: galing sa file
  return require("./serviceAccountKey.json");
}

let auth = null;

try {
  const firebaseApp = getApps().length
    ? getApps()[0]
    : initializeApp({ credential: cert(loadServiceAccount()) });

  auth = getAuth(firebaseApp);
} catch (error) {
  console.error("FIREBASE INIT FAILED:", error.message);
}

// ========================================
// MIDDLEWARE
// ========================================

app.use(cors());
app.use(express.json());

// Harangin ang mga sensitive files para hindi ma-download ng kahit sino
const BLOCKED = [
  /^\/serviceAccountKey\.json$/i,
  /^\/server\.js$/i,
  /^\/package(-lock)?\.json$/i,
  /^\/vercel\.json$/i,
  /^\/\.env/i,
  /^\/\.git/i,
  /^\/node_modules/i
];

app.use((req, res, next) => {
  let p = req.path;
  try {
    p = decodeURIComponent(p);
  } catch (e) {}

  if (BLOCKED.some((rule) => rule.test(p))) {
    return res.status(404).end();
  }
  next();
});

// Serve files from main CampusCart folder
app.use(express.static(__dirname));

// Serve files from Student folder
app.use(express.static(path.join(__dirname, "Student")));

// ========================================
// STUDENT DASHBOARD PAGE
// ========================================

app.get("/student-dashboard.html", (req, res) => {
  res.sendFile(path.join(__dirname, "Student", "student-dashboard.html"));
});

// ========================================
// HELPER
// ========================================

function requireFirebase(res) {
  if (!auth) {
    res.status(500).json({
      success: false,
      message: "Server is not configured correctly."
    });
    return false;
  }
  return true;
}

// ========================================
// CHECK REGISTERED ACCOUNT
// ========================================

app.post("/api/check-account", async (req, res) => {
  if (!requireFirebase(res)) return;

  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const role = String(req.body?.role || "").trim().toLowerCase();

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required."
      });
    }

    if (!["student", "canteen"].includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Invalid account type."
      });
    }

    try {
      const user = await auth.getUserByEmail(email);

      return res.json({
        success: true,
        exists: true,
        uid: user.uid
      });
    } catch (error) {
      if (error.code === "auth/user-not-found") {
        return res.json({ success: true, exists: false });
      }

      console.error("Firebase error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to check account."
      });
    }
  } catch (error) {
    console.error("CHECK ACCOUNT ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Server error."
    });
  }
});

// ========================================
// RESET PASSWORD
// ========================================

app.post("/api/reset-password", async (req, res) => {
  if (!requireFirebase(res)) return;

  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required."
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters."
      });
    }

    const user = await auth.getUserByEmail(email);

    await auth.updateUser(user.uid, { password });

    return res.json({
      success: true,
      message: "Password updated successfully."
    });
  } catch (error) {
    console.error("RESET PASSWORD ERROR:", error);

    if (error.code === "auth/user-not-found") {
      return res.status(404).json({
        success: false,
        message: "Account not found."
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to reset password."
    });
  }
});

// ========================================
// START SERVER (local lang) / EXPORT (Vercel)
// ========================================

if (require.main === module) {
  const PORT = process.env.PORT || 3000;

  app.listen(PORT, () => {
    console.log("====================================");
    console.log(" CAMPUS CART BACKEND");
    console.log("====================================");
    console.log(`Server running at http://localhost:${PORT}`);
    console.log(auth ? "Firebase Admin connected." : "Firebase NOT connected.");
    console.log("====================================");
  });
}

module.exports = app;
