import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { TV } from './App';
import { Remote } from './Remote';

const isRemote = window.location.pathname.startsWith('/remote');

createRoot(document.getElementById('root')!).render(<StrictMode>{isRemote ? <Remote /> : <TV />}</StrictMode>);
