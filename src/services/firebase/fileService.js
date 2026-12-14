/**
 * fileService.js
 * Firebase Storage service for file uploads and management
 */

import { db, storage } from '../../firebaseConfig';
import {
  collection, doc, getDoc, getDocs, updateDoc, addDoc, deleteDoc, query, where, orderBy, serverTimestamp,
  onSnapshot, writeBatch,
} from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import { auth } from '../../firebaseConfig';

// Collections
const COLLECTIONS = {
  FILES: 'files',
  FILE_SHARES: 'fileShares',
};

// File types
export const FILE_TYPES = {
  IMAGE: { extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'], icon: '🖼️', color: '#10b981' },
  DOCUMENT: { extensions: ['pdf', 'doc', 'docx', 'txt', 'rtf'], icon: '📄', color: '#3b82f6' },
  SPREADSHEET: { extensions: ['xls', 'xlsx', 'csv'], icon: '📊', color: '#10b981' },
  PRESENTATION: { extensions: ['ppt', 'pptx', 'key'], icon: '📽️', color: '#f59e0b' },
  VIDEO: { extensions: ['mp4', 'avi', 'mov', 'webm'], icon: '🎬', color: '#8b5cf6' },
  AUDIO: { extensions: ['mp3', 'wav', 'ogg', 'm4a'], icon: '🎵', color: '#ec4899' },
  ARCHIVE: { extensions: ['zip', 'rar', '7z', 'tar', 'gz'], icon: '📦', color: '#64748b' },
  CODE: { extensions: ['js', 'ts', 'py', 'java', 'cpp', 'c', 'html', 'css', 'json'], icon: '💻', color: '#6366f1' },
  OTHER: { extensions: [], icon: '📁', color: '#94a3b8' },
};

// Get file type from extension
export const getFileType = (filename) => {
  const ext = filename.split('.').pop()?.toLowerCase();
  for (const [key, type] of Object.entries(FILE_TYPES)) {
    if (type.extensions.includes(ext)) return key;
  }
  return 'OTHER';
};

// Get user ID
const getUserId = () => auth?.currentUser?.uid || 'anonymous';

// File Service
export const fileService = {
  // Upload file with progress tracking
  uploadFile(file, metadata = {}) {
    return new Promise((resolve, reject) => {
      const userId = getUserId();
      const fileId = `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const storagePath = `files/${userId}/${fileId}/${file.name}`;
      const storageRef = ref(storage, storagePath);

      const task = uploadBytesResumable(storageRef, file);

      task.on('state_changed',
        (snapshot) => {
          const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
          metadata.onProgress?.(progress);
        },
        (error) => reject(error),
        async () => {
          try {
            const downloadURL = await getDownloadURL(task.snapshot.ref);

            // Save file metadata to Firestore
            const fileData = {
              id: fileId,
              name: file.name,
              originalName: file.name,
              size: file.size,
              type: file.type,
              extension: file.name.split('.').pop()?.toLowerCase(),
              fileType: getFileType(file.name),
              storagePath,
              downloadURL,
              uploadedBy: userId,
              uploadedAt: serverTimestamp(),
              ...metadata,
            };

            const docRef = await addDoc(collection(db, COLLECTIONS.FILES), fileData);
            resolve({ ...fileData, key: docRef.id, progress: 100 });
          } catch (error) {
            reject(error);
          }
        }
      );
    });
  },

  // Get all files (with optional filters)
  async getFiles(filters = {}) {
    let q = query(collection(db, COLLECTIONS.FILES), orderBy('uploadedAt', 'desc'));

    if (filters.uploadedBy) {
      q = query(q, where('uploadedBy', '==', filters.uploadedBy));
    }
    if (filters.fileType) {
      q = query(q, where('fileType', '==', filters.fileType));
    }
    if (filters.folderId) {
      q = query(q, where('folderId', '==', filters.folderId));
    }

    const snap = await getDocs(q);
    return snap.docs.map(d => ({ key: d.id, ...d.data() }));
  },

  // Get file by ID
  async getFile(fileId) {
    const snap = await getDoc(doc(db, COLLECTIONS.FILES, fileId));
    return snap.exists() ? { key: snap.id, ...snap.data() } : null;
  },

  // Delete file
  async deleteFile(fileId) {
    const file = await this.getFile(fileId);
    if (!file) throw new Error('File not found');

    // Delete from Storage
    const storageRef = ref(storage, file.storagePath);
    await deleteObject(storageRef);

    // Delete from Firestore
    await deleteDoc(doc(db, COLLECTIONS.FILES, fileId));

    return true;
  },

  // Update file metadata
  async updateFile(fileId, updates) {
    await updateDoc(doc(db, COLLECTIONS.FILES, fileId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  },

  // Share file with users
  async shareFile(fileId, userIds, permission = 'view') {
    const batch = writeBatch(db);
    userIds.forEach(userId => {
      const ref = doc(collection(db, COLLECTIONS.FILE_SHARES));
      batch.set(ref, {
        fileId,
        sharedWith: userId,
        permission,
        sharedAt: serverTimestamp(),
        sharedBy: getUserId(),
      });
    });
    await batch.commit();
  },

  // Get shared files
  async getSharedFiles(userId) {
    const q = query(
      collection(db, COLLECTIONS.FILE_SHARES),
      where('sharedWith', '==', userId)
    );
    const snap = await getDocs(q);

    const fileIds = snap.docs.map(d => d.data().fileId);
    if (fileIds.length === 0) return [];

    // Fetch files
    const files = await Promise.all(fileIds.map(id => this.getFile(id)));
    return files.filter(Boolean);
  },

  // Get file statistics
  async getStats(userId) {
    const files = await this.getFiles({ uploadedBy: userId });
    const totalSize = files.reduce((sum, f) => sum + (f.size || 0), 0);
    const byType = {};
    files.forEach(f => {
      byType[f.fileType] = (byType[f.fileType] || 0) + 1;
    });

    return {
      totalFiles: files.length,
      totalSize,
      totalSizeFormatted: formatBytes(totalSize),
      byType,
    };
  },

  // Subscribe to files (real-time)
  subscribeToFiles(userId, callback) {
    const q = query(
      collection(db, COLLECTIONS.FILES),
      where('uploadedBy', '==', userId),
      orderBy('uploadedAt', 'desc')
    );
    return onSnapshot(q, (snap) => {
      const files = snap.docs.map(d => ({ key: d.id, ...d.data() }));
      callback(files);
    });
  },
};

// Format bytes
export const formatBytes = (bytes, decimals = 2) => {
  if (!+bytes) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
};

export default fileService;
