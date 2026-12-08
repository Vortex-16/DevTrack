import { frontendRoadmap } from './frontend';
import { backendRoadmap } from './backend';
import { fullstackRoadmap } from './fullstack';
import { aiMlRoadmap } from './aiMl';
import { cybersecurityRoadmap } from './cybersecurity';
import { devopsRoadmap } from './devops';
import { mobileRoadmap } from './mobile';
import { dsaCpRoadmap } from './dsaCp';

// Compute topic counts
const withCounts = (roadmap) => {
    const totalTopics = roadmap.sections.reduce((acc, s) => acc + s.topics.length, 0);
    return { ...roadmap, totalTopics };
};

export const allRoadmaps = [
    withCounts(frontendRoadmap),
    withCounts(backendRoadmap),
    withCounts(fullstackRoadmap),
    withCounts(aiMlRoadmap),
    withCounts(cybersecurityRoadmap),
    withCounts(devopsRoadmap),
    withCounts(mobileRoadmap),
    withCounts(dsaCpRoadmap),
];

export const getRoadmapById = (id) => allRoadmaps.find((r) => r.id === id);
