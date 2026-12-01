import { createContext, useContext, useState } from "react";
import {
  loginUser,
  logoutUser,
  getCurrentUser,
  updateStoredUser,
} from "../services/authService";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => getCurrentUser());

  // Login and save the authenticated user
  const login = async (email, password, slug) => {
    const data = await loginUser(email, password, slug);
    setUser(data.user);
    return data.user;
  };

  // Logout and clear the saved session
  const logout = () => {
    logoutUser();
    setUser(null);
  };

  // Update parts of the saved user, e.g. { mustChangePassword: false }.
  const updateUser = (changes) => {
    setUser(updateStoredUser(changes));
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
};

// Custom hook to access authentication. Kept next to its provider; this
// only affects hot reload while developing.
// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  return useContext(AuthContext);
};
