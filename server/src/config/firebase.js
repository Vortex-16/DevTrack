/**
 * Firebase Admin SDK Configuration
 */

const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getFirestore: getAdminFirestore, FieldValue, Timestamp, FieldPath } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { getMessaging } = require('firebase-admin/messaging');

// Modular compat wrapper so all firebase-admin@14 callers (apps, credential, firestore, auth, messaging) work seamlessly
const admin = {
    get apps() {
        return getApps();
    },
    initializeApp,
    credential: { cert },
    firestore: Object.assign(() => getAdminFirestore(), {
        FieldValue,
        Timestamp,
        FieldPath,
    }),
    auth: () => getAuth(),
    messaging: () => getMessaging(),
};

let db = null;

const initializeFirebase = () => {
    return new Promise((resolve, reject) => {
        try {
            // Check if Firebase is already initialized
            if (getApps().length > 0) {
                db = getAdminFirestore();
                resolve(db);
                return;
            }

            // Validate required environment variables
            const requiredVars = ['FIREBASE_PROJECT_ID', 'FIREBASE_PRIVATE_KEY', 'FIREBASE_CLIENT_EMAIL'];

            for (const varName of requiredVars) {
                if (!process.env[varName]) {
                    throw new Error(`Missing required environment variable: ${varName}`);
                }
            }

            // Initialize Firebase Admin SDK
            initializeApp({
                credential: cert({
                    projectId: process.env.FIREBASE_PROJECT_ID,
                    privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
                    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
                }),
            });

            db = getAdminFirestore();

            // Firestore settings
            db.settings({
                ignoreUndefinedProperties: true,
            });

            resolve(db);
        } catch (error) {
            reject(new Error(`Firebase initialization failed: ${error.message}`));
        }
    });
};

// Get Firestore instance
const getFirestore = () => {
    if (!db) {
        throw new Error('Firebase not initialized. Call initializeFirebase() first.');
    }
    return db;
};

// Collection references (for easy access)
const collections = {
    users: () => getFirestore().collection('users'),
    logs: () => getFirestore().collection('logs'),
    activities: () => getFirestore().collection('activities'),
    projects: () => getFirestore().collection('projects'),
    tasks: () => getFirestore().collection('tasks'),
    bookmarks: () => getFirestore().collection('bookmarks'),
    goals: () => getFirestore().collection('goals'),
    showcases: () => getFirestore().collection('showcases'),
    resumes: () => getFirestore().collection('resumes'),
    endorsements: () => getFirestore().collection('endorsements'),
    reports: () => getFirestore().collection('reports'),
    publicScanQuotas: () => getFirestore().collection('publicScanQuotas'),
    publicRepoScans: () => getFirestore().collection('publicRepoScans'),

    // ─── Monetization ────────────────────────────────────────────────────────
    subscriptions: () => getFirestore().collection('subscriptions'),
    usageLogs: () => getFirestore().collection('usageLogs'),
    payments: () => getFirestore().collection('payments'),
};

module.exports = {
    initializeFirebase,
    getFirestore,
    collections,
    admin,
};
