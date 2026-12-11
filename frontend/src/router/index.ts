import { createRouter, createWebHistory } from 'vue-router';
import { restoreSession } from '../api/client';
import LoginView from '../views/LoginView.vue';
import UsersView from '../views/UsersView.vue';
import RolesView from '../views/RolesView.vue';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: LoginView },
    { path: '/', name: 'users', component: UsersView, meta: { requiresAuth: true } },
    { path: '/roles', name: 'roles', component: RolesView, meta: { requiresAuth: true } },
  ],
});

router.beforeEach(async (to) => {
  const signedIn = await restoreSession();
  if (to.meta.requiresAuth && !signedIn) {
    return { name: 'login', query: { redirect: to.fullPath } };
  }
  if (to.name === 'login' && signedIn) {
    return { name: 'users' };
  }
});

export default router;
