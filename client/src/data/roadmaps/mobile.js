export const mobileRoadmap = {
    id: 'mobile',
    title: 'Mobile App Engineering',
    description: 'Build responsive iOS & Android apps with React Native, Flutter, or native stacks',
    icon: '📱',
    color: '#6366f1',
    gradient: 'from-indigo-500 to-blue-600',
    totalTopics: 0,
    sections: [
        {
            id: 'mobile-ui',
            title: 'Cross-Platform UI & Navigation',
            color: '#6366f1',
            topics: [
                { id: 'rn-flutter', label: 'React Native (Expo) or Flutter Fundamentals', type: 'required' },
                { id: 'safe-areas', label: 'Safe Areas, Responsive Screens & Touch Gestures', type: 'required' },
                { id: 'nav-stacks', label: 'Stack, Tab & Deep-Link Navigation', type: 'required' },
            ],
        },
        {
            id: 'state-offline',
            title: 'State, Offline Storage & APIs',
            color: '#06b6d4',
            topics: [
                { id: 'async-storage', label: 'Local Storage (SQLite / MMKV / SecureStore)', type: 'required' },
                { id: 'api-sync', label: 'Offline-First Sync & Optimistic Updates', type: 'recommended' },
                { id: 'push-notifs', label: 'Push Notifications & Background Tasks', type: 'recommended' },
            ],
        },
        {
            id: 'release-perf',
            title: 'Performance & Store Releases',
            color: '#10b981',
            topics: [
                { id: 'list-perf', label: '60fps Lists, Memory Profiling & Bundle Optimization', type: 'required' },
                { id: 'app-signing', label: 'App Signing, TestFlight & Play Console Releases', type: 'optional' },
            ],
        },
    ],
};
