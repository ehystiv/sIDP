export type JwtPayload = {
  sub: string;
  username: string;
  /** Session id: ties the token to one signed-in device. */
  sid: string;
};
