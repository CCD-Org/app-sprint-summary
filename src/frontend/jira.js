// FRG-37: Jira REST from the browser as the viewer (no Forge function, no compute cost).
import { requestJira } from '@forge/bridge';
import { jiraClient } from '../lib/jira-data';

export const jira = jiraClient(requestJira);
