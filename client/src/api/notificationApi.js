import client from './axiosClient';

const root = '/notifications';

export const getNotifications = () => 
  client.get(root).then(response => response.data);

export const markAsRead = (id) => 
  client.patch(`${root}/${id}/read`).then(response => response.data);

export const markAllRead = () => 
  client.patch(`${root}/read-all`).then(response => response.data);
