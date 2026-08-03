export const generateToken = (user, message, statusCode, res) => {
  const token = user.generateJWT();

  const cookieExpireDays = parseInt(process.env.COOKIE_EXPIRE, 10) || 1;
  const expireDate = new Date(
    Date.now() + cookieExpireDays * 24 * 60 * 60 * 1000,
  );

  const cookieOptions = {
    expires: expireDate,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "None" : "Lax",
    path: "/",
  };

  // Remove password field if present
  const userObj = user.toObject ? user.toObject() : { ...user };
  if (userObj.password) delete userObj.password;

  res.status(statusCode).cookie("token", token, cookieOptions).json({
    success: true,
    message,
    user: userObj,
  });
};
