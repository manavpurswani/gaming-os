import { StrictMode, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';

// The phone loads only the remote, and the TV only the home screen, so a phone on weak Wi-Fi gets a small page.
const isRemote = window.location.pathname.startsWith('/remote');
const root = createRoot(document.getElementById('root')!);
const screen: Promise<ComponentType> = isRemote ? import('./Remote').then((m) => m.Remote) : import('./App').then((m) => m.TV);
screen.then((Screen) => root.render(<StrictMode><Screen /></StrictMode>));
