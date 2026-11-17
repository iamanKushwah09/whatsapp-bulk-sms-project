import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 45000
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('wa_cloud_token');
  if (token && token !== 'undefined' && token !== 'null') {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Never auto-logout or hard-reload the page on random 401s or network hiccups.
    // The session is maintained seamlessly in localStorage.
    return Promise.reject(error);
  }
);

export default api;
