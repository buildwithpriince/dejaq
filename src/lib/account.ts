// The account on the client: log in with Google, the sign-up details, log out. The login
// itself happens on the server; this code never sees a token.

import type {
  AccountResponse, AddCollegeRequest, AddCollegeResponse, College, CollegesResponse, LoginResponse, SaveProfileRequest,
} from "@shared/account";
import { countAction } from "./count";
import { forgetThisBrowser } from "./me";
import { send } from "./session";

// Not getMine(): looking at the login page must not create a device session.
export const getAccount = () => send<AccountResponse>("GET", "/api/account");

export const saveProfile = (body: SaveProfileRequest) => send<AccountResponse>("PUT", "/api/account", body);

/** Leaves for Google. Comes back to `next`, or to the sign-up page first. */
export async function logInWithGoogle(next: string): Promise<void> {
  const { url } = await send<LoginResponse>("POST", "/api/auth/google", { next });
  countAction("login");
  window.location.assign(url);
}

/** Logs this browser out and clears what it kept, because the next person here may be somebody else. */
export async function logOut(): Promise<void> {
  await send("POST", "/api/auth/logout", {});
  await forgetThisBrowser();
}

export const findColleges = async (typed: string): Promise<College[]> =>
  (await send<CollegesResponse>("GET", `/api/colleges?q=${encodeURIComponent(typed)}`)).colleges;

export const addCollege = async (body: AddCollegeRequest): Promise<College> =>
  (await send<AddCollegeResponse>("POST", "/api/colleges", body)).college;
