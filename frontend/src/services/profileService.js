
import { apiRequest } from "./api";

export const getProfile = () => apiRequest("/users/profile");

export const updateProfile = (profileData) =>
  apiRequest("/users/profile", {
    method: "PUT",
    body: JSON.stringify(profileData),
  });


  
// Any logged-in user changes their own password. The change signs out every
// other device, so the server sends a new token to keep this one signed in.
export const changePassword = async (currentPassword, newPassword) => {
  const data = await apiRequest("/users/password", {
    method: "PUT",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (data?.token) localStorage.setItem("token", data.token);
  return data;
};
