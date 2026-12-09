/**
 * Enhancements on top of the server-rendered page.
 * Without this file the two screens stack and scroll (and the countdown stays hidden).
 */
import './countdown.js';
import { startDriveApp } from './motion/app.ts';

startDriveApp({ debug: new URLSearchParams(location.search).has('debug') });
