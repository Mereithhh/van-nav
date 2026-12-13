import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { unregister } from './serviceWorker';

console.log('欢迎使用 Van Nav v2.0');
console.log('项目地址: https://github.com/Mereithhh/van-nav');

const container = document.getElementById('root');
const root = createRoot(container!);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

unregister();
