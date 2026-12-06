import type { Chat, Line, Project } from '../src/index.js';

export const lines: Line[] = [
  { id: 'm1', from: 'me', text: 'Deploy the site, please.', buttons: [], pending: false },
  { id: 'm2', from: 'agent', text: 'I will run `docker compose up -d` on the server.\nAllow?', buttons: [[{ text: 'Allow', data: 'ap:1:a' }, { text: 'Deny', data: 'ap:1:d' }]], pending: false },
  { id: '', from: 'me', text: 'And check the logs after.', buttons: [], pending: true },
  { id: '', from: 'me', text: 'This one did not leave.', buttons: [], pending: false, failed: true },
];

export const projects: Project[] = [
  { id: 1, name: 'Site', goal: 'Build and run the company site', status: 'active', access: 'own' },
  { id: 2, name: 'Research', goal: 'Collect sources on agents', status: 'active', access: 'read' },
];

export const chats: Chat[] = [
  { id: 'ws:p1', kind: 'private', title: 'Owner' },
  { id: 'telegram:-100:5', kind: 'project', title: 'Site', project: 1, channel: 'telegram' },
];
