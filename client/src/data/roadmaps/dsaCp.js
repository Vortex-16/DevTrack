export const dsaCpRoadmap = {
    id: 'dsa_cp',
    title: 'DSA & Competitive Coding',
    description: 'Master data structures, algorithmic problem solving, and turn solves into GitHub proof',
    icon: '🧩',
    color: '#f59e0b',
    gradient: 'from-amber-500 to-orange-600',
    totalTopics: 0,
    sections: [
        {
            id: 'complexity-core',
            title: 'Complexity & Core Structures',
            color: '#f59e0b',
            topics: [
                { id: 'big-o', label: 'Time & Space Complexity (Big-O Analysis)', type: 'required' },
                { id: 'arrays-hashing', label: 'Arrays, Prefix Sums & Hash Maps', type: 'required' },
                { id: 'two-pointers', label: 'Two Pointers & Sliding Window Patterns', type: 'required' },
                { id: 'stacks-queues', label: 'Monotonic Stacks, Queues & Linked Lists', type: 'required' },
            ],
        },
        {
            id: 'trees-graphs',
            title: 'Recursion, Trees & Graphs',
            color: '#3b82f6',
            topics: [
                { id: 'binary-search', label: 'Binary Search on Answers & Rotated Arrays', type: 'required' },
                { id: 'trees-bfs-dfs', label: 'Binary Trees, BST, Traversals (BFS/DFS)', type: 'required' },
                {
                    id: 'graphs-shortest',
                    label: 'Graphs, Topological Sort, Union-Find & Dijkstra',
                    type: 'recommended',
                },
            ],
        },
        {
            id: 'dp-portfolio',
            title: 'Dynamic Programming & Public Proof',
            color: '#10b981',
            topics: [
                { id: 'dp-patterns', label: '1D/2D Dynamic Programming, Knapsack & LIS', type: 'required' },
                { id: 'tries-heaps', label: 'Heaps (Priority Queue), Tries & Segment Trees', type: 'optional' },
                { id: 'public-dsa-repo', label: 'Document Pattern Notes in a Public GitHub Repo', type: 'recommended' },
            ],
        },
    ],
};
