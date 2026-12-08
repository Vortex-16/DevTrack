export const cybersecurityRoadmap = {
    id: 'cybersecurity',
    title: 'Cybersecurity & AppSec',
    description: 'Master defensive security, OWASP Top 10, networking, and automated auditing',
    icon: '🛡️',
    color: '#f43f5e',
    gradient: 'from-rose-500 to-orange-600',
    totalTopics: 0,
    sections: [
        {
            id: 'systems-net',
            title: 'Networking & Linux Core',
            color: '#f43f5e',
            topics: [
                { id: 'tcp-tls', label: 'TCP/IP, DNS, HTTP & TLS Handshakes', type: 'required' },
                { id: 'linux-perms', label: 'Linux Permissions, Processes & Shell Auditing', type: 'required' },
                { id: 'wireshark', label: 'Packet Inspection & Traffic Analysis', type: 'recommended' },
            ],
        },
        {
            id: 'appsec-owasp',
            title: 'Web & Application Security',
            color: '#f59e0b',
            topics: [
                { id: 'owasp-top10', label: 'OWASP Top 10 (XSS, SQLi, SSRF, IDOR)', type: 'required' },
                { id: 'auth-hardening', label: 'JWT, Session Security, CORS & CSP Headers', type: 'required' },
                { id: 'input-validation', label: 'Schema Validation & URL Sanitization', type: 'required' },
                {
                    id: 'crypto-basics',
                    label: 'Hashing (Argon2/bcrypt), HMAC & Secret Management',
                    type: 'recommended',
                },
            ],
        },
        {
            id: 'devsecops',
            title: 'DevSecOps & Threat Modeling',
            color: '#6366f1',
            topics: [
                { id: 'sast-codeql', label: 'SAST Scanning (CodeQL / Semgrep) in CI', type: 'required' },
                { id: 'dep-audit', label: 'SBOM & Dependency Vulnerability Triage (OSV)', type: 'recommended' },
                { id: 'ctf-practice', label: 'Hands-on Defensive Labs (TryHackMe / HTB)', type: 'optional' },
            ],
        },
    ],
};
