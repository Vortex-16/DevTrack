require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const { initializeFirebase, collections } = require('../src/config/firebase');
const {
    computeDeveloperGradeAndTier,
    sendAnniversaryTestEmail,
} = require('../src/services/anniversaryCampaignService');

async function main() {
    const to = process.argv[2] || 'vikash9c35@gmail.com';
    let githubUsername = 'Vortex-16';
    let name = 'Vikash';
    let rankInfo = { grade: 'S+', tier: 'Streak Legend', score: 92 };

    try {
        await initializeFirebase();
        const snap = await collections.users().where('email', '==', to).limit(1).get();
        if (!snap.empty) {
            const doc = snap.docs[0];
            const d = doc.data();
            githubUsername = d.githubUsername || githubUsername;
            name = d.name || name;

            const projectsSnap = await collections.projects().where('uid', '==', doc.id).select('commits').get();
            const totalCommits = projectsSnap.docs.reduce((sum, p) => sum + (Number(p.data().commits) || 0), 0);
            rankInfo = computeDeveloperGradeAndTier({
                streak: d.streak,
                longestStreak: d.longestStreak,
                consistencyScore: d.consistencyScore,
                dnaScore: d.dnaScore,
                totalCommits,
            });
        }
    } catch {
        // Fallback if Firebase env isn't set locally
    }

    console.log(
        `📧 Sending test email to ${to} (${githubUsername}, Grade ${rankInfo.grade} • ${rankInfo.tier}, score ${rankInfo.score})...`
    );
    const res = await sendAnniversaryTestEmail(to, name, githubUsername, rankInfo);
    console.log('Result:', res);
    process.exit(res.success ? 0 : 1);
}

main().catch((err) => {
    console.error('Failed:', err);
    process.exit(1);
});
