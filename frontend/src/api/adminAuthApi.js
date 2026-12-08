
import api from "./client";
import {
  getToken,
  logout,
} from "../auth/session";

export const adminClient = api;
export const getAdminToken = getToken;

export function adminLogout() {
  logout();
}
