import ProfileDesk from '../components/ProfileDesk';
import { useSearchInput } from '../hooks/useSearchInput';
import { ResetFilters } from '../components/common/PageState';
import { useSearchParams } from 'react-router-dom';
/* --- File: src/pages/UserManagementPage.js --- */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Typography, Button, Space, 
  Modal, Form, Input, Select, Alert, Dropdown, Checkbox,
  App as AntApp, Col, Row, Tag, Divider, List, Grid
} from 'antd'; 
import {
    PlusOutlined, ImportOutlined, KeyOutlined, UnlockOutlined, FileExcelOutlined,
    ExportOutlined, ArrowLeftOutlined, MoreOutlined, CameraOutlined,
} from '@ant-design/icons';
import {
    EditOutlined, DeleteOutlined, SearchOutlined, LockOutlined, DownloadOutlined,
} from '../theme/outlinedIcons';
import { db } from '../firebaseConfig';
import {
    collection, doc, getDocsFromServer, onSnapshot, updateDoc
} from 'firebase/firestore';

import { getFunctions, httpsCallable } from 'firebase/functions';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { accountEnrollment, createAccountWorkbook, readAccountWorkbook } from '../utils/accountImport';

import { useAuth } from '../context/UserContext';
import { getRoles, getPrimaryRole, ROLE_LABELS } from '../utils/roles';
import EditUserModal from '../components/EditUserModal';
import { DirectoryCard, DirectoryIdentity, DirectoryResults, DirectorySurface, directoryColumns } from '../components/common/DirectorySurface';
import StudentPauseModal from '../components/StudentPauseModal';
import StudentAvatarReview, { studentPhotoStates } from '../components/StudentAvatarReview';
import { requiresStudentPhoto, visibleProfilePhoto } from '../services/firebase/profileAvatar';
import { isDateOnly, studentPauseDate } from '../utils/studentPause';

const { Text, Paragraph } = Typography;
const { Option } = Select;
const { TextArea } = Input; 
const { useBreakpoint } = Grid;
const roleOptions = [{ value: 'all', label: 'Tất cả vai trò' },
    ...Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))];
const statusOptions = [{ value: 'all', label: 'Tất cả trạng thái' },
    { value: 'active', label: 'Đang hoạt động' }, { value: 'inactive', label: 'Ngừng hoạt động' }];
const photoOptions = [{ value: 'all', label: 'Tất cả ảnh' },
    ...Object.entries(studentPhotoStates).map(([value, state]) => ({ value, label: state.label }))];

function filterFromUrl(params, key, options) {
    const value = params.get(key);
    return options.some(option => option.value === value) ? value : 'all';
}

const sendsWelcomeEmail = roles => Boolean(roles?.length) && roles.every(role => role === 'student' || role === 'parent');

async function createManagedAccount(details) {
    const sendWelcomeEmail = sendsWelcomeEmail(details.roles);
    const { data } = await httpsCallable(getFunctions(), 'createManagedAccount')({ ...details, sendWelcomeEmail });
    return { email: data.email, password: details.password, welcomeEmailSent: sendWelcomeEmail ? data.welcomeEmailSent === true : null };
}
const roleLabel = role => ROLE_LABELS[role] || role || 'Chưa có vai trò';
const accountName = account => account.displayName || account.email || account.key;
const statusLabel = account => account.status === 'inactive'
    ? (getRoles(account).includes('student') ? 'Đã nghỉ học' : 'Ngừng hoạt động')
    : (getRoles(account).includes('student') ? 'Đang học' : 'Đang hoạt động');

const normalizeText = (str) => {
  if (!str) return '';
  return str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
};

function UserManagementPage() {
  const { userData, allClasses, hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const canRead = isAdmin;
  const { message, modal } = AntApp.useApp();
  const fileInputRef = useRef(null);
  const isMobile = !useBreakpoint().xl;
  const assignableRoles = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }));
  const classOptions = allClasses.map(item => ({ value: item.key, label: item.className || item.name || item.key }));
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [reload, setReload] = useState(0);
  const [selectedAccountIds, setSelectedAccountIds] = useState([]);
  const [accountsToDelete, setAccountsToDelete] = useState([]);
  const [deletingAccounts, setDeletingAccounts] = useState(false);
  const actorId = userData?.auth?.uid;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [form] = Form.useForm();
  
  const [searchParams, setSearchParams] = useSearchParams();
  const currentParams = useRef(searchParams);
  const editingId = searchParams.get('edit');
  const [pauseStudent, setPauseStudent] = useState(null);
  const [reviewStudent, setReviewStudent] = useState(null);
  const editingProfile = users.find(item => item.key === editingId);
  const enrolledClasses = student => allClasses.filter(item => item.studentIds?.includes(student.key));
  const pauseTags = student => enrolledClasses(student).map(item => {
    const entry = item.studentStatuses?.[student.key];
    if (entry?.status !== 'paused') return null;
    const future = entry.leave?.date > studentPauseDate(Date.now());
    return <Tag key={item.key} color="gold" title={item.className}>
        {future ? `Bảo lưu từ ${entry.leave.date.split('-').reverse().join('/')}` : 'Bảo lưu'}
    </Tag>;
  });
  
  // STATE CHO MODAL RESET MẬT KHẨU
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetUser, setResetUser] = useState(null);
  
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [batchConfirmLoading, setBatchConfirmLoading] = useState(false);
  const [batchForm] = Form.useForm();
  const [previewList, setPreviewList] = useState([]);

  const filterRole = filterFromUrl(searchParams, 'role', roleOptions);
  const filterStatus = filterFromUrl(searchParams, 'status', statusOptions);
  const photoFilter = isAdmin ? filterFromUrl(searchParams, 'photo', photoOptions) : 'all';
  const { query: searchText, inputProps: searchInput } = useSearchInput({
      value: searchParams.get('q') ?? '',
      onQueryChange: value => setFilters({ q: value }, true),
  });
  const { query: filterClass, inputProps: classSearchInput } = useSearchInput({
      value: searchParams.get('class') ?? '',
      onQueryChange: value => setFilters({ class: value }, true),
  });
  const waitingPhotos = users.filter(item => requiresStudentPhoto(item) && (item.studentPhoto?.reviewStatus || item.studentPhoto?.status) === 'pending').length;
  const filtersActive = Boolean(searchText || filterClass || filterRole !== 'all' || filterStatus !== 'all' || photoFilter !== 'all');

  useEffect(() => {
      currentParams.current = searchParams;
      return () => { currentParams.current = null; };
  }, [searchParams]);

  function updateDirectoryUrl(changes, { replace = false, expectedEdit } = {}) {
      const previous = currentParams.current;
      if (!previous || (expectedEdit && previous.get('edit') !== expectedEdit)) return;
      const next = new URLSearchParams(previous);
      for (const [key, value] of Object.entries(changes)) {
          if (value === null || value === '') next.delete(key);
          else next.set(key, value);
      }
      if (next.toString() === previous.toString()) return;
      currentParams.current = next;
      setSearchParams(next, { replace, preventScrollReset: true });
  }

  function setFilters(changes, replace = false) {
      updateDirectoryUrl({ ...changes, page: null }, { replace });
  }

  function setFilterChoice(key, value) {
      setFilters({ [key]: value === 'all' ? null : value });
  }

  function clearFilters() {
      setFilters({ q: null, class: null, role: null, status: null, photo: null });
  }

  useEffect(() => {
      if (!canRead) return undefined;
      setLoading(true);
      setLoadError(false);
      return onSnapshot(collection(db, 'users'), snapshot => {
          setUsers(snapshot.docs.map(row => ({ ...row.data(), key: row.id })));
          setLoading(false);
      }, () => {
          setLoading(false);
          setLoadError(true);
      });
  }, [canRead, reload]);

  const processedUsers = useMemo(() => {
      const usersById = new Map(users.map(account => [account.key, account]));
      const classNames = new Map();
      const namesByClassId = new Map();
      for (const classroom of allClasses) {
          namesByClassId.set(classroom.key, classroom.className || classroom.name || classroom.key);
          const members = new Set([...(classroom.studentIds || []), classroom.teacherId, ...(classroom.teacherIds || [])]);
          for (const member of members) {
              if (!member) continue;
              const names = classNames.get(member) || [];
              names.push(classroom.className || classroom.key);
              classNames.set(member, names);
          }
      }
      const search = normalizeText(searchText);
      const classSearch = normalizeText(filterClass);
      return users.flatMap(account => {
          const roles = getRoles(account);
          const assigned = roles.includes('coordinator') && Array.isArray(account.coordinatorClassIds)
              ? account.coordinatorClassIds.map(classId => namesByClassId.get(classId)).filter(Boolean) : [];
          const classes = [...new Set([...(classNames.get(account.key) || []), ...assigned])];
          const child = roles.includes('parent')
              ? usersById.get(account.studentId)?.displayName || 'Chưa liên kết' : '';
          if ((search && ![account.displayName, account.email, account.personalEmail, account.studentCode]
              .some(value => normalizeText(String(value || '')).includes(search)))
              || (filterRole !== 'all' && !roles.includes(filterRole))
              || (photoFilter !== 'all' && !(requiresStudentPhoto(account) && ((account.studentPhoto?.reviewStatus || account.studentPhoto?.status) || 'missing') === photoFilter))
              || (classSearch && !classes.some(name => normalizeText(name).includes(classSearch)))
              || (filterStatus !== 'all' && filterStatus !== (account.status === 'inactive' ? 'inactive' : 'active'))) return [];
          return [{ ...account, classes, child }];
      }).sort((a, b) => {
          const roleOrder = (getPrimaryRole(a) || '').localeCompare(getPrimaryRole(b) || '');
          return roleOrder || (a.displayName || a.email || '').localeCompare(b.displayName || b.email || '', 'vi');
      });
  }, [users, searchText, filterRole, filterClass, filterStatus, photoFilter, allClasses]);

  const selectableAccounts = useMemo(() => processedUsers.filter(account => account.key !== actorId), [processedUsers, actorId]);
  useEffect(() => {
      const eligible = new Set(selectableAccounts.map(account => account.key));
      setSelectedAccountIds(ids => ids.every(id => eligible.has(id)) ? ids : ids.filter(id => eligible.has(id)));
  }, [selectableAccounts]);
  const selectedAccounts = selectableAccounts.filter(account => selectedAccountIds.includes(account.key));
  const hasDeleteFailures = accountsToDelete.some(row => row.reason);

  const pageSize = isMobile ? 10 : 15;
  const requestedPage = Number(searchParams.get('page'));
  const currentPage = Number.isSafeInteger(requestedPage) && requestedPage > 1
      ? Math.min(requestedPage, Math.max(1, Math.ceil(processedUsers.length / pageSize))) : 1;
  const pagination = {
      current: currentPage, pageSize, showSizeChanger: false, hideOnSinglePage: true,
      onChange: page => updateDirectoryUrl({ page: page === 1 ? null : page }),
  };

  // --- HÀM XUẤT EXCEL (Tất cả hoặc theo kết quả lọc) ---
  const handleExportExcel = () => {
      if (!processedUsers || processedUsers.length === 0) {
          message.warning("Không có dữ liệu nào để xuất!");
          return;
      }

      // Chuẩn bị dữ liệu để xuất
      const exportData = processedUsers.map((user, index) => ({
          "STT": index + 1,
          "Họ và Tên": user.displayName || '',
          "Email Hệ Thống": user.email || '',
          "Email Cá Nhân": user.personalEmail || '',
          "Vai trò": getRoles(user).map(roleLabel).join(', '),
          "Trạng thái": statusLabel(user),
          "Lớp / Liên kết": [...user.classes, user.child].filter(Boolean).join(', ')
      }));

      // Khởi tạo Worksheet
      const ws = XLSX.utils.json_to_sheet(exportData);
      
      // Chỉnh độ rộng các cột cho đẹp mắt
      ws['!cols'] = [
          { wch: 5 },  // STT
          { wch: 25 }, // Họ và Tên
          { wch: 35 }, // Email Hệ Thống
          { wch: 35 }, // Email Cá Nhân
          { wch: 15 }, // Vai trò
          { wch: 15 }, // Trạng thái
          { wch: 25 }  // Lớp / Liên kết
      ];
      
      // Tạo Workbook và tải xuống
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "DanhSachNguoiDung");
      
      const dateStr = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `DanhSachNguoiDung_${dateStr}.xlsx`);
      message.success("Xuất dữ liệu thành công!");
  };

  // --- HÀM TẢI FILE MẪU EXCEL ---
  const handleDownloadTemplate = async () => {
      setDownloadingTemplate(true);
      try {
          const classes = await getDocsFromServer(collection(db, 'classes'));
          const workbook = await createAccountWorkbook(classes.docs.map(item => item.data()));
          const file = new Blob([await workbook.xlsx.writeBuffer()], {
              type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          });
          saveAs(file, 'Mau_Nhap_Nguoi_Dung.xlsx');
      } catch {
          message.error('Chưa tải được mẫu Excel. Hãy thử lại.');
      } finally {
          setDownloadingTemplate(false);
      }
  };

  // --- HÀM TẠO USER ---
  const showModal = () => { form.setFieldsValue({ password: crypto.randomUUID() }); setIsModalOpen(true); };
  
  const handleOk = async (values) => {
    try {
      setConfirmLoading(true);
      const created = await createManagedAccount({
        ...accountEnrollment(values, allClasses),
        password: sendsWelcomeEmail(values.roles) ? crypto.randomUUID() : values.password,
        ...(values.roles.includes('coordinator') ? { coordinatorClassIds: values.coordinatorClassIds || [] } : {}),
      });
      setIsModalOpen(false);
      form.resetFields();
      showCreatedCredentials([created], []);
    } catch (error) {
      message.error(error.message || 'Chưa tạo được tài khoản. Vui lòng thử lại.');
    } finally {
      setConfirmLoading(false);
    }
  };
  
  const handleCancel = () => { setIsModalOpen(false); form.resetFields(); };

  async function handleEditUser(values) {
      await httpsCallable(getFunctions(), 'adminUpdateAccountProfile')(values);
      message.success(values.account.roles
          ? `Đã cập nhật vai trò tài khoản thành ${values.account.roles.map(roleLabel).join(', ')}.`
          : 'Đã lưu thông tin tài khoản.');
  }

  const showCreatedCredentials = (created, failures) => {
      const sent = created.filter(account => account.welcomeEmailSent === true).length;
      const failedMail = created.filter(account => account.welcomeEmailSent === false).length;
      const handoff = created.filter(account => account.welcomeEmailSent == null);
      modal.info({
          title: created.length ? `Đã tạo ${created.length} tài khoản` : 'Chưa tạo được tài khoản nào',
          width: 580,
          okText: 'Đóng',
          content: <>
              {sent > 0 && <p>{created.length === 1
                  ? <>Đã gửi liên kết đặt mật khẩu đến <Text strong>{created[0].email}</Text>.</>
                  : `Đã gửi liên kết đặt mật khẩu cho ${sent} tài khoản.`}</p>}
              {failedMail > 0 && <Alert type="warning" showIcon message={`Đã tạo ${failedMail} tài khoản nhưng chưa xác nhận gửi được email.`}
                  description="Dùng Đặt lại mật khẩu để gửi lại liên kết cho các tài khoản sau." />}
              {created.filter(item => item.welcomeEmailSent === false).map(item => <p key={item.email}>{item.email}</p>)}
              {handoff.length > 0 && <p>Hãy bàn giao riêng thông tin cho các tài khoản không gửi thư tự động.</p>}
              {failures.length > 0 && <p role="status">{failures.length} dòng chưa tạo được. Sửa các dòng này trước khi nhập lại.</p>}
              {failures.length > 0 && <ul style={{ maxHeight: 180, overflow: 'auto' }}>
                  {failures.map(({ row, reason }) => <li key={row}>Dòng {row} · {reason}</li>)}
              </ul>}
              <div style={{ maxHeight: 360, overflow: 'auto' }}>
                  {handoff.map(({ email, password }) => (
                      <div key={email} style={{ marginBottom: 12 }}>
                          <Text strong>{email}</Text>
                          <Paragraph copyable={{ text: password }} style={{ marginBottom: 0 }}>{password}</Paragraph>
                      </div>
                  ))}
              </div>
          </>,
      });
  };

  const createAccountRows = async rows => {
      const created = [];
      const failures = [];
      for (const row of rows) {
          try {
              const details = accountEnrollment(row, allClasses);
              const password = crypto.randomUUID();
              created.push(await createManagedAccount({ ...details, password }));
          } catch (error) {
              failures.push({ row: row.row, reason: error.message || 'Chưa tạo được tài khoản. Hãy thử lại.' });
          }
      }
      return { created, failures };
  };

  const handleExcelUpload = async event => {
      const file = event.target.files[0];
      event.target.value = '';
      if (!file) return;
      try {
          const rows = readAccountWorkbook(await file.arrayBuffer());
          if (!rows.length) {
              message.warning('File chưa có dòng tài khoản để nhập.');
              return;
          }
          modal.confirm({
              title: `Xác nhận nhập ${rows.length} tài khoản?`,
              content: 'Campus sẽ gửi thông tin đăng nhập đến email cá nhân của học sinh và phụ huynh vừa được tạo. Học sinh có tên lớp hợp lệ sẽ được tự động gắn vào lớp đó.',
              okText: 'Nhập tài khoản',
              cancelText: 'Hủy',
              onOk: async () => {
                  const { created, failures } = await createAccountRows(rows);
                  showCreatedCredentials(created, failures);
              },
          });
      } catch (error) {
          message.error('Không đọc được file. Vui lòng kiểm tra định dạng và chọn lại.');
      }
  };

  // --- HÀM THAY ĐỔI TRẠNG THÁI HỌC (ĐÌNH CHỈ / KHÔI PHỤC) ---
  const toggleUserStatus = (user) => {
      const isCurrentlyInactive = user.status === 'inactive';
      const newStatus = isCurrentlyInactive ? 'active' : 'inactive';
      const actionText = isCurrentlyInactive ? 'Khôi phục' : 'Báo nghỉ học';
      
      modal.confirm({
          title: <span style={{fontSize: 18, fontWeight: 700}}>{actionText} cho học viên {user.displayName}?</span>,
          content: isCurrentlyInactive 
              ? 'Học viên sẽ được đưa trở lại danh sách lớp.' 
              : 'Học viên sẽ bị ẩn khỏi danh sách điểm danh, chấm điểm, thi cử. (Lịch sử học cũ vẫn được giữ nguyên).',
          okText: 'Xác nhận',
          okButtonProps: { danger: !isCurrentlyInactive, style: {borderRadius: 50, fontWeight: 700} },
          cancelText: 'Hủy',
          cancelButtonProps: { style: {borderRadius: 50} },
          onOk: async () => {
              try {
                  const userRef = doc(db, 'users', user.key);
                  await updateDoc(userRef, {
                      status: newStatus,
                      updatedAt: new Date().toISOString()
                  });
                  message.success(`Đã ${actionText.toLowerCase()} thành công!`);
              } catch (e) {
                  message.error('Lỗi khi cập nhật trạng thái: ' + e.message);
              }
          }
      });
  };

  // --- HÀM RESET MẬT KHẨU (Cloud Function tự gửi email) ---
  const showResetModal = (user) => {
      setResetUser(user);
      setIsResetModalOpen(true);
  };
  const handleResetCancel = () => { setIsResetModalOpen(false); setResetUser(null); };
  
  const handleResetOk = async () => {
      try {
          setConfirmLoading(true);
          const { data } = await httpsCallable(getFunctions(), 'adminResetPassword')({ uid: resetUser.key });
          handleResetCancel();
          if (data.emailSent) message.success('Đã gửi liên kết đặt mật khẩu đến email cá nhân.');
          else modal.info({
              title: 'Mật khẩu tạm thời',
              content: <><p>Gửi mật khẩu này cho đúng người qua kênh đã xác minh. Mật khẩu chỉ hiển thị tại đây.</p><Text code copyable>{data.temporaryPassword}</Text></>,
          });
      } catch (e) {
          console.error("Lỗi hệ thống:", e);
          message.error('Lỗi khi xử lý: ' + e.message);
      } finally {
          setConfirmLoading(false);
      }
  };


  // --- HÀM XÓA USER ---
  const confirmDelete = async (user) => {
    await modal.confirm({
      title: <span style={{fontWeight: 700}}>Xóa tài khoản {user.displayName}?</span>, 
      content: 'Quyền đăng nhập và hồ sơ tài khoản sẽ bị xóa vĩnh viễn. Email có thể dùng để tạo tài khoản mới.',
      okText: 'Xóa vĩnh viễn', okButtonProps: { danger: true, style: {borderRadius: 50} }, 
      cancelText: 'Hủy', cancelButtonProps: { style: {borderRadius: 50} },
      onOk: async () => {
        try {
          await httpsCallable(getFunctions(), 'deleteManagedAccount')({ uid: user.key });
          message.success('Đã xóa tài khoản. Có thể sử dụng lại email đăng nhập.');
        } catch (error) {
          message.error(error.message || 'Chưa xóa được tài khoản. Vui lòng thử lại.');
          throw error;
        }
      }
    });
  };

  const openBulkDelete = () => {
      setAccountsToDelete(selectedAccounts.map(account => ({ account })));
  };

  const deleteSelectedAccounts = async () => {
      if (!isAdmin || deletingAccounts || !accountsToDelete.length) return;
      setDeletingAccounts(true);
      const deletedIds = new Set();
      const failures = [];
      try {
          const removeAccount = httpsCallable(getFunctions(), 'deleteManagedAccount');
          for (const { account } of accountsToDelete) {
              try {
                  await removeAccount({ uid: account.key });
                  deletedIds.add(account.key);
              } catch (error) {
                  failures.push({ account, reason: error.message || 'Vui lòng thử lại.' });
              }
          }
          setSelectedAccountIds(ids => ids.filter(id => !deletedIds.has(id)));
          setAccountsToDelete(failures);
          if (deletedIds.size) message.success(`Đã xóa ${deletedIds.size} tài khoản.`);
      } catch (error) {
          message.error(error.message || 'Chưa xóa được tài khoản. Vui lòng thử lại.');
      } finally {
          setDeletingAccounts(false);
      }
  };

  // --- HÀM BATCH IMPORT TỪ TEXTAREA ---
  const showBatchModal = () => { setIsBatchModalOpen(true); batchForm.resetFields(); setPreviewList([]); };
  const handleBatchModalCancel = () => { setIsBatchModalOpen(false); setPreviewList([]); };
  
  const handleBatchFormChange = () => {
      const { names, roles } = batchForm.getFieldsValue(['names', 'roles']);
      if(!names || !roles?.length) { setPreviewList([]); return; }
      
      setPreviewList(names.split('\n').flatMap((line, index) => {
          if (!line.trim()) return [];
          const [displayName, personalEmail, birthDate, phoneNumber, schoolName, className, studentEnrollmentDate] =
              line.split(',').map(value => value.trim());
          return [{
              key: index, row: index + 1, displayName, personalEmail, birthDate, phoneNumber, schoolName,
              className, studentEnrollmentDate, roles,
          }];
      }));
  };

  const handleBatchOk = async () => {
      if(!previewList.length) return;
      setBatchConfirmLoading(true);
      try {
          const { created, failures } = await createAccountRows(previewList);
          handleBatchModalCancel();
          showCreatedCredentials(created, failures);
      } finally {
          setBatchConfirmLoading(false);
      }
  };

  // --- CỘT BẢNG ---
  function renderIdentity(account) {
      const name = account.displayName || account.email || 'Tài khoản';
      const photoState = requiresStudentPhoto(account)
          ? studentPhotoStates[(account.studentPhoto?.reviewStatus || account.studentPhoto?.status)] || studentPhotoStates.missing : null;
      return <DirectoryIdentity name={name} photoURL={visibleProfilePhoto(account)}>
          {account.email && <span>{account.email}</span>}
          {account.personalEmail && account.personalEmail !== account.email && <span>Email cá nhân · {account.personalEmail}</span>}
          {account.studentCode && <span>Mã học viên · {account.studentCode}</span>}
          {photoState && <Tag color={photoState.color}>{photoState.label}</Tag>}
      </DirectoryIdentity>;
  }

  function renderRoles(account) {
      const roles = getRoles(account);
      return <div className="accounts-tags">
          {roles.length ? roles.map(role => <Tag key={role} className="accounts-role" data-role={role}>{roleLabel(role)}</Tag>)
              : <span className="accounts-muted">Chưa có vai trò</span>}
      </div>;
  }

  function renderLinks(account) {
      const values = [...account.classes, account.child].filter(Boolean);
      return values.length ? <ul className="accounts-links">{values.map((value, index) => <li key={index}>{value}</li>)}</ul>
          : <span className="accounts-muted">—</span>;
  }

  function renderStatus(account) {
      return <div className="accounts-tags">
          <Tag color={account.status === 'inactive' ? 'default' : 'green'}>{statusLabel(account)}</Tag>
          {account.accessSuspended && <Tag color="red">Đã khóa đăng nhập</Tag>}
          {getRoles(account).includes('student') && pauseTags(account)}
      </div>;
  }

  function renderActions(account) {
      const student = getRoles(account).includes('student');
      const photoStatus = (account.studentPhoto?.reviewStatus || account.studentPhoto?.status);
      const name = account.displayName || account.email || 'tài khoản';
      const items = [
          { key: 'reset', label: 'Đặt lại mật khẩu', icon: <KeyOutlined />, onClick: () => showResetModal(account) },
          ...(student && enrolledClasses(account).length ? [{ key: 'leave', label: 'Bảo lưu', onClick: () => setPauseStudent(account) }] : []),
          ...(student ? [{
              key: 'status', label: account.status === 'inactive' ? 'Khôi phục học' : 'Báo nghỉ học',
              icon: account.status === 'inactive' ? <UnlockOutlined /> : <LockOutlined />,
              onClick: () => toggleUserStatus(account),
          }] : []),
          ...(requiresStudentPhoto(account) ? [{key:'history',label:'Lịch sử hồ sơ',onClick:()=>updateDirectoryUrl({history:account.key})}] : []),
          ...(requiresStudentPhoto(account) && photoStatus ? [{
              key: 'photo', label: photoStatus === 'pending' ? 'Duyệt ảnh' : 'Xem trạng thái ảnh',
              icon: <CameraOutlined />, onClick: () => setReviewStudent(account.key),
          }] : []),
          ...(account.key !== userData?.auth?.uid ? [
              { type: 'divider' },
              { key: 'access', label: account.accessSuspended ? 'Mở khóa đăng nhập' : 'Khóa đăng nhập',
                icon: account.accessSuspended ? <UnlockOutlined /> : <LockOutlined />, danger: !account.accessSuspended,
                onClick: () => {
                    const suspended = !account.accessSuspended;
                    const label = suspended ? 'Khóa đăng nhập' : 'Mở khóa đăng nhập';
                    modal.confirm({ title: `${label} cho ${name}?`, okText: label, cancelText: 'Hủy',
                        okButtonProps: { danger: suspended },
                        onOk: async () => {
                            try {
                                await httpsCallable(getFunctions(), 'setAccountAccess')({ uid: account.key, suspended });
                                message.success('Đã cập nhật quyền đăng nhập.');
                            } catch (error) { message.error(error.message); throw error; }
                        },
                    });
                } },

              { key: 'delete', label: 'Xóa tài khoản', icon: <DeleteOutlined />, danger: true, onClick: () => confirmDelete(account) },
          ] : []),
      ];
      return <Space size={6} className="accounts-row-actions">
          <Button size="small" icon={<EditOutlined aria-hidden="true" />} aria-label={`Chỉnh sửa ${name}`}
              onClick={() => updateDirectoryUrl({ edit: account.key })}>Chỉnh sửa</Button>
          <Dropdown menu={{ items }} trigger={['click']}>
              <Button size="small" icon={<MoreOutlined aria-hidden="true" />} aria-label={`Tác vụ khác cho ${name}`} />
          </Dropdown>
      </Space>;
  }

  const columns = directoryColumns({ identity: renderIdentity, roles: renderRoles, links: renderLinks,
      status: renderStatus, actions: isAdmin ? renderActions : undefined });

  if (!canRead) return <Alert message="Bạn không có quyền quản lý tài khoản." type="info" showIcon />;

  if (isModalOpen) {
      return <div className="accounts-directory"><section className="accounts-create accounts-surface" aria-labelledby="create-account-title">
          <header className="accounts-create-header">
              <Button icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={handleCancel}>Danh sách tài khoản</Button>
              <h2 id="create-account-title">Thêm tài khoản</h2>
          </header>
          <Form form={form} layout="vertical" onFinish={handleOk} disabled={confirmLoading}>
              <Form.Item name="displayName" label="Họ và tên" rules={[{ required: true, whitespace: true }]}>
                  <Input maxLength={160} />
              </Form.Item>
              <div className="accounts-create-fields">
                  <Form.Item name="personalEmail" label="Email cá nhân dùng để đăng nhập"
                      rules={[{ required: true, type: 'email', message: 'Nhập email cá nhân hợp lệ.' }]}
                      extra="Campus gửi thông tin đăng nhập của học sinh và phụ huynh đến địa chỉ này.">
                      <Input type="email" maxLength={254} />
                  </Form.Item>
                  <Form.Item name="roles" label="Vai trò" rules={[{ required: true }]}>
                      <Select mode="multiple" options={assignableRoles} />
                  </Form.Item>
                  <Form.Item noStyle shouldUpdate={(previous, next) => previous.roles !== next.roles}>
                      {({ getFieldValue }) => getFieldValue('roles')?.includes('coordinator') &&
                          <Form.Item name="coordinatorClassIds" label="Lớp được phân công" preserve={false}>
                              <Select mode="multiple" showSearch optionFilterProp="label" placeholder="Chọn một hoặc nhiều lớp"
                                  options={classOptions} />
                          </Form.Item>}
                  </Form.Item>
                  <Form.Item noStyle shouldUpdate={(previous, next) => previous.roles !== next.roles}>
                      {({ getFieldValue }) => !sendsWelcomeEmail(getFieldValue('roles')) && <Form.Item name="password" label="Mật khẩu tạm" rules={[{ required: true, min: 10, max: 128 }]}>
                          <Input.Password />
                      </Form.Item>}
                  </Form.Item>
              </div>
              <Form.Item noStyle shouldUpdate={(previous, next) => previous.roles !== next.roles}>
                  {({ getFieldValue }) => getFieldValue('roles')?.includes('student') && (
                      <div className="accounts-create-fields">
                          <Form.Item name="birthDate" label="Ngày sinh" preserve={false}><Input type="date" /></Form.Item>
                          <Form.Item name="phoneNumber" label="Số điện thoại" preserve={false}><Input type="tel" maxLength={32} /></Form.Item>
                          <Form.Item name="schoolName" label="Trường đang học" preserve={false}><Input maxLength={160} /></Form.Item>
                          <Form.Item name="studentClassId" label="Lớp học" preserve={false}>
                              <Select allowClear showSearch optionFilterProp="label" options={classOptions} placeholder="Chọn lớp học" />
                          </Form.Item>
                          <Form.Item noStyle shouldUpdate={(previous, next) => previous.studentClassId !== next.studentClassId}>
                              {({ getFieldValue }) => getFieldValue('studentClassId') && <Form.Item name="studentEnrollmentDate"
                                  label="Ngày bắt đầu học" preserve={false} initialValue={studentPauseDate(Date.now())}
                                  extra="Điểm danh và bài được giao chung cho lớp bắt đầu tính từ ngày này."
                                  rules={[{ validator: (_, value) => isDateOnly(value) ? Promise.resolve()
                                      : Promise.reject(new Error('Chọn ngày bắt đầu học.')) }]}>
                                  <Input type="date" />
                              </Form.Item>}
                          </Form.Item>
                      </div>
                  )}
              </Form.Item>
              <Button type="primary" htmlType="submit" loading={confirmLoading}>Tạo tài khoản</Button>
          </Form>
      </section></div>;
  }

  return (
    <div className="accounts-directory">
      {isAdmin && searchParams.get('history') && <ProfileDesk key={searchParams.get('history')} users={users} studentId={searchParams.get('history')}
          onClose={()=>updateDirectoryUrl({history:null},{replace:true})}/>}
      <DirectorySurface title="Danh sách tài khoản" filterLabel="Bộ lọc tài khoản"
          summary={loading ? 'Đang tải danh sách…' : `${processedUsers.length}${filtersActive ? ` / ${users.length}` : ''} tài khoản`}
          actions={<>
                  {isAdmin && <Button onClick={() => setFilterChoice('photo', photoFilter === 'pending' ? 'all' : 'pending')}
                      aria-pressed={photoFilter === 'pending'}>Chờ duyệt ảnh <strong>{waitingPhotos}</strong></Button>}
                  <Dropdown trigger={['click']} menu={{ items: [
                      { key: 'bulk', label: 'Thêm hàng loạt', icon: <ImportOutlined />, onClick: showBatchModal },
                      { key: 'import', label: 'Nhập Excel', icon: <FileExcelOutlined />, onClick: () => fileInputRef.current?.click() },
                      { key: 'template', label: downloadingTemplate ? 'Đang tạo file mẫu…' : 'Tải file mẫu', disabled: downloadingTemplate,
                          icon: <DownloadOutlined />, onClick: handleDownloadTemplate },
                      { key: 'export', label: 'Xuất Excel', icon: <ExportOutlined />, onClick: handleExportExcel },
                  ] }}><Button>Nhập / xuất</Button></Dropdown>
                  <Button type="primary" icon={<PlusOutlined aria-hidden="true" />} onClick={showModal}>Thêm tài khoản</Button>
                  <input type="file" ref={fileInputRef} hidden accept=".xlsx, .xls, .csv" onChange={handleExcelUpload} />
          </>}
          filters={<>
              <label className="accounts-search">Tìm tài khoản
                  <Input aria-label="Tên, email hoặc mã học viên" {...searchInput} placeholder="Tên, email hoặc mã học viên"
                      prefix={<SearchOutlined aria-hidden="true" />} allowClear />
              </label>
              <div><label htmlFor="accounts-role">Vai trò</label>
                  <Select id="accounts-role" aria-label="Vai trò" value={filterRole} onChange={value => setFilterChoice('role', value)}
                      options={roleOptions} />
              </div>
              <div><label htmlFor="accounts-status">Trạng thái</label>
                  <Select id="accounts-status" aria-label="Trạng thái" value={filterStatus} onChange={value => setFilterChoice('status', value)}
                      options={statusOptions} />
              </div>
              {isAdmin && <div><label htmlFor="accounts-photo">Ảnh đại diện</label>
                  <Select id="accounts-photo" aria-label="Trạng thái ảnh đại diện" value={photoFilter} onChange={value => setFilterChoice('photo', value)}
                      options={photoOptions} />
              </div>}
              <label>Lớp học
                  <Input aria-label="Tên lớp học" {...classSearchInput} placeholder="Nhập tên lớp" allowClear />
              </label>
              {filtersActive && <div className="accounts-reset"><ResetFilters onClick={clearFilters} /></div>}
          </>}>

          {loadError && <Alert type="error" showIcon message="Chưa tải được danh sách tài khoản."
              action={<Button size="small" onClick={() => setReload(value => value + 1)}>Thử lại</Button>} />}
          {selectableAccounts.length > 0 && <div className="accounts-selection">
              <Checkbox checked={selectedAccounts.length === selectableAccounts.length}
                  indeterminate={selectedAccounts.length > 0 && selectedAccounts.length < selectableAccounts.length}
                  disabled={loading || loadError || deletingAccounts}
                  onChange={event => setSelectedAccountIds(event.target.checked ? selectableAccounts.map(account => account.key) : [])}>
                  Chọn tất cả kết quả ({selectableAccounts.length})
              </Checkbox>
              {selectedAccounts.length > 0 && <Space wrap>
                  <span aria-live="polite">Đã chọn {selectedAccounts.length} tài khoản</span>
                  <Button danger icon={<DeleteOutlined aria-hidden="true" />} disabled={loading || loadError || deletingAccounts}
                      onClick={openBulkDelete}>Xóa đã chọn</Button>
              </Space>}
          </div>}
          <DirectoryResults mobile={isMobile} loading={loading} rowKey="key" rows={processedUsers} pagination={pagination}
              rowSelection={{
                  selectedRowKeys: selectedAccounts.map(account => account.key),
                  hideSelectAll: true,
                  onChange: setSelectedAccountIds,
                  getCheckboxProps: account => ({
                      disabled: account.key === actorId || loading || loadError || deletingAccounts,
                      'aria-label': `Chọn tài khoản ${accountName(account)}`,
                  }),
              }}
              empty="Không tìm thấy tài khoản" columns={columns} renderCard={account => (
                  <DirectoryCard identity={renderIdentity(account)} status={renderStatus(account)} roles={renderRoles(account)}
                      links={renderLinks(account)} actions={<Space wrap>
                          <Checkbox checked={selectedAccountIds.includes(account.key)}
                              disabled={account.key === actorId || loading || loadError || deletingAccounts}
                              aria-label={`Chọn tài khoản ${accountName(account)}`}
                              onChange={event => {
                                  const { checked } = event.target;
                                  setSelectedAccountIds(ids => checked ? [...ids, account.key] : ids.filter(id => id !== account.key));
                              }}>Chọn</Checkbox>
                          {renderActions(account)}
                      </Space>} />
              )} />
      </DirectorySurface>

      <Modal title={`Xóa vĩnh viễn ${accountsToDelete.length} tài khoản?`}
          open={accountsToDelete.length > 0} onOk={deleteSelectedAccounts}
          onCancel={() => setAccountsToDelete([])} confirmLoading={deletingAccounts}
          okText={hasDeleteFailures ? 'Thử xóa lại' : 'Xóa vĩnh viễn'} okButtonProps={{ danger: true }}
          cancelText="Hủy" cancelButtonProps={{ disabled: deletingAccounts }}
          closable={!deletingAccounts} keyboard={!deletingAccounts} maskClosable={false}>
          <p>Quyền đăng nhập và hồ sơ của các tài khoản bên dưới sẽ bị xóa vĩnh viễn.</p>
          {hasDeleteFailures && <Alert type="error" showIcon
              message={`Chưa xóa được ${accountsToDelete.length} tài khoản. Bạn có thể thử lại.`} />}
          <ul className="accounts-delete-list">
              {accountsToDelete.map(({ account, reason }) => <li key={account.key}>
                  <strong>{accountName(account)}</strong>
                  {account.email && account.email !== accountName(account) && <div>{account.email}</div>}
                  {reason && <Text type="danger">{reason}</Text>}
              </li>)}
          </ul>
      </Modal>

      {pauseStudent && <StudentPauseModal student={pauseStudent} classes={enrolledClasses(pauseStudent)}
          actor={userData} onClose={() => setPauseStudent(null)} />}
      {reviewStudent && hasRole('admin') && users.some(item => item.key === reviewStudent) && <StudentAvatarReview key={`photo-${reviewStudent}`}
          student={users.find(item => item.key === reviewStudent)} onClose={() => setReviewStudent(null)} onReviewed={action => {
            setReviewStudent(null);
            message.success(action === 'approve' ? 'Đã duyệt ảnh đại diện.' : 'Đã yêu cầu học viên tải lại ảnh.');
          }} />}

      {editingProfile && isAdmin && <EditUserModal key={editingProfile.key}
          onClose={() => updateDirectoryUrl({ edit: null }, { replace: true, expectedEdit: editingProfile.key })}
          onSave={handleEditUser} onReset={showResetModal}
          onPhotoReview={setReviewStudent} profile={editingProfile} actorId={userData.auth.uid}
          allUsers={users} classes={allClasses} />}

      {/* MODAL RESET MẬT KHẨU */}
      <Modal 
          title={<span style={{fontSize: 22, fontWeight: 700, color: "var(--page-ink, #1e293b)"}}><KeyOutlined style={{marginRight: 8}}/>Cấp lại mật khẩu</span>}
          open={isResetModalOpen} onOk={handleResetOk} onCancel={handleResetCancel} confirmLoading={confirmLoading} zIndex={1100}
          okText="Xác nhận cấp lại" okButtonProps={{danger: true, className: "btn-bounce lg-btn", style: {borderRadius: 50, fontWeight: 800}}}
          cancelButtonProps={{className: "lg-btn", style: {borderRadius: 50, fontWeight: 600}}} centered
      >
          <div style={{marginBottom: 20, fontSize: 15, color: "var(--page-ink, #1e293b)"}}>
              Hệ thống sẽ gửi liên kết đặt mật khẩu đến email cá nhân của <strong>{resetUser?.displayName}</strong>. Nếu chưa có email cá nhân, hệ thống sẽ cấp mật khẩu tạm để bạn bàn giao riêng.
          </div>
      </Modal>

      {/* MODAL THÊM HÀNG LOẠT BẰNG TEXTAREA */}
      <Modal
          title={<span style={{fontSize: 22, fontWeight: 700, color: "var(--page-ink, #1e293b)"}}>Thêm tài khoản hàng loạt</span>}
          open={isBatchModalOpen} onOk={handleBatchOk} onCancel={handleBatchModalCancel} confirmLoading={batchConfirmLoading} width={isMobile ? '94%' : 850}
          okText="Tạo Danh Sách" okButtonProps={{className: "btn-glow lg-btn", style: {borderRadius: 50, height: 44, padding: '0 28px', fontWeight: 800}}}
          cancelButtonProps={{className: "lg-btn", style: {borderRadius: 50, height: 44, fontWeight: 600}}} centered
      >
        <Form form={batchForm} layout="vertical" onValuesChange={handleBatchFormChange} disabled={batchConfirmLoading} style={{marginTop: 20}}>
            <Alert message="Họ tên, Email cá nhân, Ngày sinh, Số điện thoại, Trường đang học, Lớp học, Ngày bắt đầu học"
                description="Mỗi người một dòng. Họ tên và email cá nhân là bắt buộc. Email cá nhân dùng để đăng nhập. Giữ dấu phẩy khi bỏ trống cột giữa. Ngày sinh dùng DD/MM/YYYY. Nếu tên trường hoặc tên lớp có dấu phẩy, hãy nhập bằng Excel."
                type="info" showIcon style={{ marginBottom: 24, borderRadius: 10, border: 'none', background: 'rgba(59,130,246,0.15)' }} />
            <Row gutter={16}>
                <Col xs={24} sm={12}><Form.Item name="roles" label={<strong style={{color: "var(--page-ink, #1e293b)"}}>Vai trò chung (có thể chọn nhiều)</strong>} rules={[{ required: true, message: 'Chọn ít nhất 1 vai trò!' }]}><Select mode="multiple" size="large" className="lg-select" style={{borderRadius: 10}}><Option value="student">Học sinh</Option><Option value="parent">Phụ huynh</Option></Select></Form.Item></Col>
            </Row>
            <p>Mỗi học sinh và phụ huynh sẽ nhận liên kết đặt mật khẩu riêng qua email cá nhân.</p>
            <Form.Item name="names" label="Danh sách tài khoản">
                <TextArea rows={6} placeholder="Nguyễn Văn A, nguyenvana@example.com&#10;Trần Thị B, tranthib@example.com" className="lg-input" style={{borderRadius: 10}} />
            </Form.Item>

            <Divider style={{borderColor: 'rgba(255,255,255,0.1)'}} />
            <Text strong style={{fontSize: 15, color: "var(--page-ink, #1e293b)"}}>Xem trước ({previewList.length} tài khoản)</Text>
            <List
                size="small"
                dataSource={previewList}
                renderItem={item => (
                    <List.Item style={{background: 'rgba(255,255,255,0.05)', borderRadius: 10, marginBottom: 8, padding: '12px 16px', border: '1px solid rgba(148,163,184,0.3)'}}>
                        <div style={{flex: 1}}>
                            <Text strong style={{color: 'rgba(139,92,246,1)', display: 'block'}}>{item.displayName || 'Thiếu họ tên'}</Text>
                            {item.personalEmail
                                ? <Text type="secondary">{item.personalEmail.toLowerCase()}</Text>
                                : <Text type="danger">Thiếu email cá nhân</Text>}
                            {item.className && <div><Text type="secondary">{item.className}</Text></div>}
                        </div>
                    </List.Item>
                )}
                style={{ marginTop: 16, maxHeight: 250, overflowY: 'auto', paddingRight: 8 }}
                className="lg-scrollbar"
            />
        </Form>
      </Modal>
    </div>
  );
}

export default UserManagementPage;
