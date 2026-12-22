require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const { sendLifecycleAlertPreview } = require('../src/services/lifecycleAlertService');

async function main() {
    const to = process.argv[2] || 'vikash9c35@gmail.com';
    console.log(`📧 Sending Phase 3 Security & Revival preview email to ${to}...`);
    const res = await sendLifecycleAlertPreview(to, 'Vikash');
    console.log('Result:', res);
    process.exit(res.success ? 0 : 1);
}

main().catch((err) => {
    console.error('Failed:', err);
    process.exit(1);
});
