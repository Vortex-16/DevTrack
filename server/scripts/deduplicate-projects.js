require('dotenv').config();
const { initializeFirebase, collections, getFirestore } = require('../src/config/firebase');
const { findDuplicateProjects } = require('../src/utils/projectSyncHelper');

async function main() {
    const isDryRun = !process.argv.includes('--execute');

    console.log('═══════════════════════════════════════════════════════════════');
    console.log('🧹 DevTrack Project Deduplication Script');
    console.log(`   Mode: ${isDryRun ? 'DRY RUN (preview only)' : '🚀 LIVE EXECUTION (deleting duplicates)'}`);
    console.log('═══════════════════════════════════════════════════════════════\n');

    try {
        await initializeFirebase();
        const snapshot = await collections.projects().get();
        const byUid = new Map();

        snapshot.docs.forEach((doc) => {
            const uid = doc.data()?.uid || '__unknown__';
            if (!byUid.has(uid)) byUid.set(uid, []);
            byUid.get(uid).push(doc);
        });

        let totalDuplicates = 0;
        const toDeleteRefs = [];

        for (const [uid, docs] of byUid.entries()) {
            const { keepByUrl, remove } = findDuplicateProjects(docs);
            if (remove.length === 0) continue;

            totalDuplicates += remove.length;
            console.log(`👤 User ${uid}: ${remove.length} duplicate project(s) found`);
            for (const entry of remove) {
                const winner = keepByUrl.get(entry.key);
                console.log(`   • DELETE ${entry.id} (${entry.key})  — keeping ${winner?.id}`);
                toDeleteRefs.push(entry.doc.ref);
            }
        }

        console.log(`\n📊 Total projects scanned : ${snapshot.size}`);
        console.log(`   Total duplicates found : ${totalDuplicates}`);

        if (!isDryRun && toDeleteRefs.length > 0) {
            const db = getFirestore();
            const BATCH_SIZE = 400;
            for (let i = 0; i < toDeleteRefs.length; i += BATCH_SIZE) {
                const batch = db.batch();
                for (const ref of toDeleteRefs.slice(i, i + BATCH_SIZE)) {
                    batch.delete(ref);
                }
                await batch.commit();
            }
            console.log(`✅ Deleted ${toDeleteRefs.length} duplicate project document(s).`);
        } else if (isDryRun && totalDuplicates > 0) {
            console.log('\n💡 Run with --execute to delete the duplicates above:');
            console.log('   node scripts/deduplicate-projects.js --execute\n');
        } else {
            console.log('\n✨ No duplicate projects found.');
        }

        process.exit(0);
    } catch (err) {
        console.error('\n❌ Project deduplication failed:', err.message);
        process.exit(1);
    }
}

main();
