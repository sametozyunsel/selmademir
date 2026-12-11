export type BlogPost = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  content: string;
  coverImage: string;
  category: string;
  date: string;
  readingTime: number;
  published: boolean;
};

export type BlogEvent = {
  id: string;
  title: string;
  slug: string;
  date: string;
  venue: string;
  description: string;
  published: boolean;
};

export type ContactMessage = {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
  read: boolean;
};

export type AdminUser = {
  id: string;
  username: string;
  role: "admin";
  mustChangePassword: boolean;
};

export type BlogSettings = {
  web3FormsKey: string;
};

export type BlogData = {
  posts: BlogPost[];
  events: BlogEvent[];
  messages: ContactMessage[];
  users: (AdminUser & { passwordHash: string; sessionVersion: number })[];
  settings: BlogSettings;
};

export type MediaUpload = {
  filename: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
  purpose?: "cover" | "inline";
};

export type ApiError = { error: string; message?: string };
