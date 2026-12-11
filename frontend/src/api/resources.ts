import api from './client';
import type { Paginated, Role, User } from '../types';

// The backend paginates lists (max 100 per page). The admin UI shows the
// first 100 entries; a pager is still to do.
const PAGE_LIMIT = 100;

export function listUsers(trashed = false) {
  return api
    .get<Paginated<User>>('/users', { params: { trashed, limit: PAGE_LIMIT } })
    .then((res) => res.data.data);
}

// Self-service endpoints: the username cannot be changed here (the backend
// rejects unknown fields), only the display name and the email.
export function updateUser(id: string, data: { name?: string; email?: string }) {
  return api.patch<User>(`/users/${id}`, data).then((res) => res.data);
}

export function deleteUser(id: string) {
  return api.delete(`/users/${id}`);
}

// Admin endpoint: brings back a soft-deleted account.
export function restoreUser(id: string) {
  return api.post(`/admin/users/${id}/restore`);
}

export function listRoles() {
  return api
    .get<Paginated<Role>>('/roles', { params: { limit: PAGE_LIMIT } })
    .then((res) => res.data.data);
}

export function createRole(data: { name: string; description?: string }) {
  return api.post<Role>('/roles', data).then((res) => res.data);
}

export function updateRole(id: string, data: { name?: string; description?: string }) {
  return api.patch<Role>(`/roles/${id}`, data).then((res) => res.data);
}

export function deleteRole(id: string) {
  return api.delete(`/roles/${id}`);
}

export function assignRole(userId: string, roleId: string) {
  return api.post<User>(`/users/${userId}/roles/${roleId}`);
}

export function removeRole(userId: string, roleId: string) {
  return api.delete<User>(`/users/${userId}/roles/${roleId}`);
}
