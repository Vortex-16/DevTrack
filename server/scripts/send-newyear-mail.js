require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const { initializeFirebase, collections } = require('../src/config/firebase');
const { sendNewYearTestEmail } = require('../src/services/newYearCampaignService');

async function main() {
    const to = process.argv[2] || 'vikash9c35@gmail.com';
    let githubUsername = 'Vortex-16';
    let name = 'Vikash';

    try {
        await initializeFirebase();
        const snap = await collections.users().where('email', '==', to).limit(1).get();
        if (!snap.empty) {
            const d = snap.docs[0].data();
            githubUsername = d.githubUsername || githubUsername;
            name = d.name || name;
        }
    } catch {
        // Fallback if Firebase env isn't set locally
    }

    console.log(`📧 Sending New Year 2027 PWA test email to ${to} (${githubUsername})...`);
    const res = await sendNewYearTestEmail(to, name, githubUsername);
    console.log('Result:', res);
    process.exit(res.success ? 0 : 1);
}

main().catch((err) => {
    console.error('Failed:', err);
    process.exit(1);
});
