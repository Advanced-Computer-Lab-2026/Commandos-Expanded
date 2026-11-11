import client from './axiosClient';

const root = '/notifications';

export const getNotifications = (page = 1, unread = false) =>
  client.get(root, { params: { page, limit: 20, unread } }).then(response => response.data);

export const markAsRead = (id) =>
  client.patch(`${root}/${id}/read`).then(response => response.data);

export const markAllRead = () =>
  client.patch(`${root}/read-all`).then(response => response.data);
