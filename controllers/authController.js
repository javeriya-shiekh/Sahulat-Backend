import bcrypt from "bcryptjs";
import User from "../models/User.js";
import Provider from "../models/Provider.js";
import Wallet from "../models/Wallet.js";
import { signToken } from "../utils/token.js";

// UPDATED: Now sends status + isVerified + area so frontend can block unverified providers
const publicUser = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  role: u.role,
  area: u.area,
  phone: u.phone,
  status: u.status || (u.role === "provider" ? "pending" : "active"),
  isVerified: u.isVerified ?? (u.role !== "provider"),
});

async function createUser({ name, email, password, role, area, phone, category }) {
  const exists = await User.findOne({ email: email.toLowerCase() });
  if (exists) {
    const err = new Error("Email already registered");
    err.status = 409;
    throw err;
  }
  const hashed = await bcrypt.hash(password, 12);
  // Providers start as pending / not verified, customers start as active
  const user = await User.create({
    name,
    email,
    password: hashed,
    role,
    area,
    phone,
    status: role === "provider" ? "pending" : "active",
    isVerified: role !== "provider",
  });

  if (role === "provider") {
    await Provider.create({ user: user._id, category, areas: area ? [area] : [], status: "pending" });
  }
  if (role === "customer") {
    await Wallet.create({ user: user._id, balance: 0 });
  }
  return user;
}

export const register = async (req, res) => {
  const { name, email, password, role = "customer", category, area, phone } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ message: "name, email and password are required" });
  }
  // NEW: Password must be at least 6 - matches frontend, and shows clear error
  if (password.length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters" });
  }
  if (!["customer", "provider"].includes(role)) {
    return res.status(400).json({ message: "Role must be customer or provider" });
  }
  if (role === "provider" && !category) {
    return res.status(400).json({ message: "category is required for providers" });
  }
  const user = await createUser({ name, email, password, role, area, phone, category });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
};

export const registerAdmin = async (req, res) => {
  const { name, email, password, inviteCode } = req.body;
  if (!inviteCode || inviteCode !== process.env.ADMIN_INVITE_CODE) {
    return res.status(403).json({ message: "Invalid invite code" });
  }
  if (!name || !email || !password) {
    return res.status(400).json({ message: "name, email and password are required" });
  }
  if (password.length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters" });
  }
  const user = await createUser({ name, email, password, role: "admin" });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
};

export const login = async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: "email and password required" });

  const user = await User.findOne({ email: email.toLowerCase() }).select("+password");
  const ok = user && (await bcrypt.compare(password, user.password));
  if (!ok) return res.status(401).json({ message: "Invalid email or password" });

  res.json({ token: signToken(user), user: publicUser(user) });
};

export const me = (req, res) => res.json(publicUser(req.user));