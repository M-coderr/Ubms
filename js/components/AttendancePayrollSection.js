// Attendance, Shifts & Workforce Payroll Module for uBMS (PagarBook Compliant)
window.uBMS = window.uBMS || {};

function AttendancePayrollSection({
  activeTab,
  setActiveTab,
  payroll,
  onUpdatePayroll,
  users,
  onUpdateUsers,
  orders,
  formatCurrency,
  formatDate
}) {
  const staffSummary = payroll?.staffSummary || [];
  const dailyAttendance = payroll?.dailyAttendance || [];
  // the dashboard shows today only (the register keeps every day)
  const todayStr = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const todaysAttendance = dailyAttendance.filter(a => a.date === todayStr);
  const pieceRateLedger = payroll?.pieceRateLedger || [];
  
  // Default Factory Shifts with PagarBook Shift Types (Monthly Basis vs Daily Basis)
  const shifts = (payroll?.shifts && payroll.shifts.length > 0) ? payroll.shifts : [
    {
      shiftId: 'SHIFT-GEN',
      name: 'General Day Shift',
      shiftType: 'Monthly Basis',
      category: 'Office & Executive',
      startTime: '09:00 AM',
      endTime: '06:00 PM',
      standardHours: 8,
      breakMinutes: 60,
      gracePeriodMinutes: 15,
      halfDayMinHours: 4.5,
      overtimeRatePerHour: 350,
      dailyWage: 0,
      description: 'Monthly salaried shift for executive & administrative staff (pro-rated per 26 days).'
    },
    {
      shiftId: 'SHIFT-PRESS',
      name: 'Printing Press Early Shift',
      shiftType: 'Daily Basis',
      category: 'Machine Operations',
      startTime: '08:00 AM',
      endTime: '05:00 PM',
      standardHours: 8,
      breakMinutes: 60,
      gracePeriodMinutes: 15,
      halfDayMinHours: 4.5,
      overtimeRatePerHour: 250,
      dailyWage: 1050,
      description: 'Daily wage basis shift for pre-press and offset machine operators (calculated per day present).'
    },
    {
      shiftId: 'SHIFT-PUNCH',
      name: 'Punching & Die Press Shift',
      shiftType: 'Daily Basis',
      category: 'Machine Operations',
      startTime: '08:30 AM',
      endTime: '05:30 PM',
      standardHours: 8,
      breakMinutes: 60,
      gracePeriodMinutes: 15,
      halfDayMinHours: 4.5,
      overtimeRatePerHour: 250,
      dailyWage: 1000,
      description: 'Daily wage basis shift for die-cutting, corner rounding, and hole punch operators.'
    },
    {
      shiftId: 'SHIFT-ARTISAN',
      name: 'Artisan Flexible Piece Shift',
      shiftType: 'Piece-Rate Basis',
      category: 'Handwork & Karigars',
      startTime: '09:00 AM',
      endTime: '07:00 PM',
      standardHours: 8,
      breakMinutes: 60,
      gracePeriodMinutes: 30,
      halfDayMinHours: 4.0,
      overtimeRatePerHour: 200,
      dailyWage: 0,
      ratePerTag: 0.30,
      description: 'Flexible assembly station for Dori attachment & plastic seal lock tagging.'
    }
  ];

  // Default Staff Loans & Advance EMI Ledger
  const loans = (payroll?.loans && payroll.loans.length > 0) ? payroll.loans : [
    {
      loanId: 'LOAN-001',
      staffId: 'USR-PRN-01',
      staffName: 'Kanu',
      role: 'Printing Operator',
      department: 'Printing Unit',
      principalAmount: 20000,
      disbursedDate: '2026-10-10',
      reason: 'Family Medical Emergency',
      monthlyEmi: 2000,
      totalTenureMonths: 10,
      totalRepaid: 4000,
      remainingBalance: 16000,
      status: 'Active',
      repaymentHistory: [
        { emiNo: 1, date: '2026-10-31', amount: 2000, method: 'Salary Auto-Deduction', note: 'October Salary EMI' },
        { emiNo: 2, date: '2026-11-01', amount: 2000, method: 'Salary Auto-Deduction', note: 'November Salary EMI' }
      ]
    },
    {
      loanId: 'LOAN-002',
      staffId: 'USR-LAB-01',
      staffName: 'Sumit',
      role: 'Dori Plastic Artisan',
      department: 'Handwork & Assembly Unit',
      principalAmount: 10000,
      disbursedDate: '2026-10-20',
      reason: 'Festival & Travel Advance',
      monthlyEmi: 1000,
      totalTenureMonths: 10,
      totalRepaid: 1000,
      remainingBalance: 9000,
      status: 'Active',
      repaymentHistory: [
        { emiNo: 1, date: '2026-10-31', amount: 1000, method: 'Salary Auto-Deduction', note: 'October Settlement' }
      ]
    }
  ];

  // Local state for filters and controls
  const [selectedDate, setSelectedDate] = React.useState(todayStr);
  const [typeFilter, setTypeFilter] = React.useState('all'); // 'all', 'office', 'operator', 'karigar'
  const [statusFilter, setStatusFilter] = React.useState('all'); // 'all', 'Present', 'Late', 'Leave'
  const [shiftFilter, setShiftFilter] = React.useState('all');
  
  // Modals state
  const [showManualPunchModal, setShowManualPunchModal] = React.useState(false);
  const [showNewShiftModal, setShowNewShiftModal] = React.useState(false);
  const [showAddEmployeeModal, setShowAddEmployeeModal] = React.useState(false);
  const [showGrantLoanModal, setShowGrantLoanModal] = React.useState(false);
  const [viewingLoanLedger, setViewingLoanLedger] = React.useState(null);
  const [collectingLoanEmi, setCollectingLoanEmi] = React.useState(null);
  const [toastMessage, setToastMessage] = React.useState(null);

  // Instant Inline Edit State for Punch Register
  // { staffId, field: 'checkIn' | 'checkOut', value }
  const [editingPunch, setEditingPunch] = React.useState(null);

  // Month-wise Report Filters
  const [reportMonth, setReportMonth] = React.useState('2026-11');
  const [reportEmployeeId, setReportEmployeeId] = React.useState('all');
  const [viewingStaffCalendar, setViewingStaffCalendar] = React.useState(null);

  // Mobile Terminal Simulator State
  const [terminalTab, setTerminalTab] = React.useState('facescan');
  const [selectedMobileStaffId, setSelectedMobileStaffId] = React.useState(staffSummary[0]?.staffId || 'USR-SADM-01');
  const [scanState, setScanState] = React.useState('idle');
  const [jobMovePieces, setJobMovePieces] = React.useState('5200');

  const showLocalToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Helper: Parse '08:30 AM' or '17:00' to minutes from midnight
  const parseTimeToMinutes = (timeStr) => {
    if (!timeStr || timeStr === '--:--') return null;
    const clean = timeStr.trim();
    const isPM = clean.toUpperCase().includes('PM');
    const isAM = clean.toUpperCase().includes('AM');
    const parts = clean.replace(/AM|PM/i, '').trim().split(':');
    let hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1], 10) || 0;
    if (isPM && hours < 12) hours += 12;
    if (isAM && hours === 12) hours = 0;
    return hours * 60 + minutes;
  };

  // Helper: Format minutes from midnight to '09:00 AM'
  const formatMinutesToTime = (totalMinutes) => {
    if (totalMinutes === null || isNaN(totalMinutes)) return '--:--';
    let hours = Math.floor(totalMinutes / 60) % 24;
    const minutes = totalMinutes % 60;
    const period = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    const mm = minutes < 10 ? `0${minutes}` : minutes;
    const hh = hours < 10 ? `0${hours}` : hours;
    return `${hh}:${mm} ${period}`;
  };

  // --- STATS COMPUTATION ---
  const totalStaffCount = staffSummary.filter(s => !s.leaveDate).length;
  function totalStaffCountActive() { return totalStaffCount; }
  const presentCount = todaysAttendance.filter(a => a.checkIn && !['Absent', 'Paid Leave', 'Unpaid Leave'].includes(a.status)).length;
  const lateCount = todaysAttendance.filter(a => a.status === 'Late').length;
  const absentOrLeaveCount = Math.max(0, totalStaffCountActive() - presentCount);
  const attendanceRate = totalStaffCount > 0 ? Math.round((presentCount / totalStaffCount) * 100) : 0;

  // Loan Metrics
  const activeLoans = loans.filter(l => l.status === 'Active');
  const totalLoanPrincipal = loans.reduce((sum, l) => sum + (Number(l.principalAmount) || 0), 0);
  const totalLoanRepaid = loans.reduce((sum, l) => sum + (Number(l.totalRepaid) || 0), 0);
  const totalLoanBalance = loans.reduce((sum, l) => sum + (Number(l.remainingBalance) || 0), 0);
  const monthlyEmiDue = activeLoans.reduce((sum, l) => sum + (Number(l.monthlyEmi) || 0), 0);

  // Dynamic Payroll Calculation Engine factoring Shift Basis (Monthly vs Daily) & Loan EMI
  const calculatedStaffList = staffSummary.map(staff => {
    const shift = shifts.find(s => s.shiftId === staff.shiftId) || shifts[0];
    const wageType = staff.wageType || (shift.shiftType === 'Daily Basis' ? 'Daily Basis' : staff.monthlySalary > 0 ? 'Monthly Basis' : 'Piece-Rate Basis');
    const presentDays = Number(staff.presentDays) || 0;
    const workingDays = Number(staff.workingDays) || 26;
    const dailyWage = Number(staff.dailyWage) || shift.dailyWage || 0;
    const monthlySalary = Number(staff.monthlySalary) || 0;
    const overtimeHours = Number(staff.overtimeHours) || 0;
    const otRate = Number(staff.overtimeRatePerHour) || shift.overtimeRatePerHour || 250;
    const overtimePay = overtimeHours * otRate;
    const bonus = Number(staff.bonus) || 0;

    // 1. Calculate Base Wage
    let baseEarnings = 0;
    if (wageType === 'Daily Basis') {
      baseEarnings = presentDays * dailyWage;
    } else if (wageType === 'Monthly Basis') {
      const perDayRate = workingDays > 0 ? (monthlySalary / workingDays) : 0;
      baseEarnings = Math.round(presentDays * perDayRate);
    } else {
      // Piece-rate (Sumit)
      baseEarnings = 0;
    }

    // 2. Loan EMI Deduction
    const staffActiveLoan = loans.find(l => l.staffId === staff.staffId && l.status === 'Active');
    const loanEmi = staffActiveLoan ? Math.min(Number(staffActiveLoan.monthlyEmi) || 0, Number(staffActiveLoan.remainingBalance) || 0) : 0;

    // 3. Gross & Net Calculation
    const grossEarnings = baseEarnings + overtimePay + bonus;
    const otherDeductions = Number(staff.deductions) || 0;
    const netPayable = Math.max(0, grossEarnings - loanEmi - otherDeductions);

    return {
      ...staff,
      wageType,
      dailyWage,
      baseEarnings,
      overtimePay,
      loanEmi,
      netPayable: staff.status === 'Paid' ? (staff.netPayable || netPayable) : netPayable,
      activeLoanId: staffActiveLoan ? staffActiveLoan.loanId : null,
      loanBalance: staffActiveLoan ? staffActiveLoan.remainingBalance : 0
    };
  });

  const totalCalculatedPayroll = calculatedStaffList.reduce((sum, s) => sum + (Number(s.netPayable) || 0), 0);
  const pendingStaffList = calculatedStaffList.filter(s => s.status !== 'Paid');
  const pendingPayrollAmount = pendingStaffList.reduce((sum, s) => sum + (Number(s.netPayable) || 0), 0);
  const disbursedPayrollAmount = calculatedStaffList.filter(s => s.status === 'Paid').reduce((sum, s) => sum + (Number(s.netPayable) || 0), 0);

  // --- HANDLERS ---

  // 1. Instant Inline Edit Check In / Check Out Handler
  const handleQuickEditPunch = (staffId, field, newTime) => {
    const matchedAtt = dailyAttendance.find(a => a.staffId === staffId && (a.date === selectedDate || !a.date));
    const shift = shifts.find(s => s.shiftId === (matchedAtt?.shiftId || 'SHIFT-GEN')) || shifts[0];

    let checkIn = field === 'checkIn' ? newTime : matchedAtt?.checkIn || '--:--';
    let checkOut = field === 'checkOut' ? newTime : matchedAtt?.checkOut || '--:--';
    
    let hoursWorked = matchedAtt?.hoursWorked || 0;
    let overtime = matchedAtt?.overtime || '0.0 hrs';
    let status = matchedAtt?.status || 'Present';

    const inMin = parseTimeToMinutes(checkIn);
    const outMin = parseTimeToMinutes(checkOut);
    const shiftStartMin = parseTimeToMinutes(shift.startTime) || 540;

    // Check Late Status
    if (inMin !== null) {
      const graceThreshold = shiftStartMin + (shift.gracePeriodMinutes || 15);
      if (inMin > graceThreshold) {
        status = 'Late';
      } else {
        status = 'Present';
      }
    }

    // Check Hours & Overtime if both times set
    if (inMin !== null && outMin !== null && outMin > inMin) {
      let netWorkingMinutes = outMin - inMin;
      if (netWorkingMinutes >= 240) {
        netWorkingMinutes -= (shift.breakMinutes || 60);
      }
      hoursWorked = Math.max(0, Number((netWorkingMinutes / 60).toFixed(2)));
      const std = shift.standardHours || 8;
      if (hoursWorked > std) {
        const otHours = Number((hoursWorked - std).toFixed(2));
        overtime = `${otHours} hrs`;
      } else {
        overtime = '0.0 hrs';
      }
      if (hoursWorked < (shift.halfDayMinHours || 4.5)) {
        status = 'Half-Day';
      }
    }

    const updatedDaily = dailyAttendance.map(att => {
      if (att.staffId === staffId && (att.date === selectedDate || !att.date)) {
        return {
          ...att,
          [field]: newTime,
          hoursWorked,
          overtime,
          status
        };
      }
      return att;
    });

    onUpdatePayroll({
      ...payroll,
      dailyAttendance: updatedDaily,
      loans
    });

    setEditingPunch(null);
    showLocalToast(`Updated ${field === 'checkIn' ? 'Check-In' : 'Check-Out'} to ${newTime} (${hoursWorked}h worked, ${overtime} OT)`);
  };

  // 2. Attendance Status Toggle
  const handleToggleAttendanceStatus = (staffId, newStatus) => {
    const updatedDaily = dailyAttendance.map(att => {
      if (att.staffId === staffId) {
        return {
          ...att,
          status: newStatus,
          hoursWorked: newStatus === 'Leave' || newStatus === 'Absent' ? 0 : att.hoursWorked || 8
        };
      }
      return att;
    });

    onUpdatePayroll({
      ...payroll,
      dailyAttendance: updatedDaily,
      loans
    });
    showLocalToast(`Attendance status updated to "${newStatus}"`);
  };


  // 5. Add / Enroll New Staff Member
  const handleAddEmployeeSubmit = (employeeData) => {
    const prefix = employeeData.employeeType === 'Office Staff' ? 'USR-ADM' : employeeData.employeeType === 'Machine Operator' ? 'USR-OPR' : 'USR-LAB';
    const newStaffId = `${prefix}-${Date.now().toString().slice(-4)}`;
    const matchedShift = shifts.find(sh => sh.shiftId === employeeData.shiftId) || shifts[0];

    // Create Team Member for users.json
    const newTeamMember = {
      id: newStaffId,
      name: employeeData.name,
      email: employeeData.email || `${employeeData.name.toLowerCase().replace(/\s+/g, '.')}@ubms.internal`,
      phone: employeeData.phone || '+91 98000 00000',
      role: employeeData.role,
      roleLabel: employeeData.role,
      department: employeeData.department,
      status: 'Active',
      avatar: employeeData.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase(),
      permissions: ['staff']
    };

    // Create Staff Summary for payroll.json
    const newSummaryItem = {
      staffId: newStaffId,
      name: employeeData.name,
      role: employeeData.role,
      employeeType: employeeData.employeeType,
      department: employeeData.department,
      shiftId: employeeData.shiftId,
      shiftName: matchedShift.name,
      wageType: employeeData.wageType, // 'Monthly Basis' | 'Daily Basis' | 'Piece-Rate Basis'
      monthlySalary: Number(employeeData.monthlySalary) || 0,
      dailyWage: Number(employeeData.dailyWage) || 0,
      ratePerTag: Number(employeeData.ratePerTag) || 0,
      workingDays: Number(employeeData.workingDays) || 26,
      presentDays: 0,
      leavesTaken: 0,
      overtimeHours: 0,
      overtimeRatePerHour: Number(employeeData.overtimeRatePerHour) || matchedShift.overtimeRatePerHour || 250,
      bonus: 0,
      deductions: 0,
      loanEmi: 0,
      loanBalance: 0,
      netPayable: 0,
      status: 'Pending',
      disbursedAt: null
    };

    // Initial daily attendance entry
    const newDailyAtt = {
      date: selectedDate,
      staffId: newStaffId,
      name: employeeData.name,
      role: employeeData.role,
      employeeType: employeeData.employeeType,
      shiftId: employeeData.shiftId,
      shiftName: matchedShift.name,
      status: 'Present',
      checkIn: '--:--',
      checkOut: '--:--',
      hoursWorked: 0,
      overtime: '0.0 hrs',
      punchMethod: 'Registered',
      device: 'System Portal',
      location: 'Factory Floor',
      locationVerified: false
    };

    // Update Users if handler available
    if (onUpdateUsers && users) {
      const updatedTeam = [...(users.team || []), newTeamMember];
      onUpdateUsers({
        ...users,
        team: updatedTeam
      });
    }

    // Update Payroll
    onUpdatePayroll({
      ...payroll,
      staffSummary: [...staffSummary, newSummaryItem],
      dailyAttendance: [newDailyAtt, ...dailyAttendance],
      loans
    });

    setShowAddEmployeeModal(false);
    showLocalToast(`Enrolled "${employeeData.name}" as ${employeeData.role} (${employeeData.wageType})!`);
  };

  // 6. Grant New Loan / Advance Handler
  const handleGrantNewLoan = (loanData) => {
    const staff = staffSummary.find(s => s.staffId === loanData.staffId);
    if (!staff) return;

    const principal = Number(loanData.principalAmount) || 10000;
    const monthlyEmi = Number(loanData.monthlyEmi) || 2000;
    const tenure = Math.ceil(principal / monthlyEmi);
    const newLoanId = `LOAN-${Date.now().toString().slice(-4)}`;

    const newLoan = {
      loanId: newLoanId,
      staffId: staff.staffId,
      staffName: staff.name,
      role: staff.role,
      department: staff.department,
      principalAmount: principal,
      disbursedDate: loanData.disbursedDate || new Date().toISOString().split('T')[0],
      reason: loanData.reason || 'Personal Advance',
      monthlyEmi: monthlyEmi,
      totalTenureMonths: tenure,
      totalRepaid: 0,
      remainingBalance: principal,
      status: 'Active',
      repaymentHistory: []
    };

    onUpdatePayroll({
      ...payroll,
      loans: [newLoan, ...loans]
    });

    setShowGrantLoanModal(false);
    showLocalToast(`Granted ${formatCurrency(principal)} loan to ${staff.name} (EMI: ${formatCurrency(monthlyEmi)}/mo)!`);
  };

  // 7. Manual Loan Repayment Handler
  const handleRecordManualEmi = (loanId, amount, note = 'Cash Repayment') => {
    const now = new Date();
    const updatedLoans = loans.map(l => {
      if (l.loanId === loanId) {
        const repayAmt = Number(amount) || l.monthlyEmi;
        const newRepaid = (Number(l.totalRepaid) || 0) + repayAmt;
        const newBal = Math.max(0, (Number(l.remainingBalance) || 0) - repayAmt);
        const historyEntry = {
          emiNo: (l.repaymentHistory || []).length + 1,
          date: now.toISOString().split('T')[0],
          amount: repayAmt,
          method: 'Manual Payment',
          note: note
        };
        return {
          ...l,
          totalRepaid: newRepaid,
          remainingBalance: newBal,
          status: newBal <= 0 ? 'Closed' : 'Active',
          repaymentHistory: [...(l.repaymentHistory || []), historyEntry]
        };
      }
      return l;
    });

    onUpdatePayroll({
      ...payroll,
      loans: updatedLoans
    });

    setCollectingLoanEmi(null);
    showLocalToast(`Recorded manual repayment of ${formatCurrency(amount)} for ${loanId}!`);
  };

  // 8. Reassign Shift Handler
  const handleAssignShift = (staffId, newShiftId) => {
    const matchedShift = shifts.find(sh => sh.shiftId === newShiftId);
    if (!matchedShift) return;

    const updatedSummary = staffSummary.map(s => {
      if (s.staffId === staffId) {
        return {
          ...s,
          shiftId: newShiftId,
          shiftName: matchedShift.name,
          wageType: s.wageType || (matchedShift.shiftType === 'Daily Basis' ? 'Daily Basis' : 'Monthly Basis'),
          dailyWage: matchedShift.dailyWage || s.dailyWage || 0
        };
      }
      return s;
    });

    const updatedDaily = dailyAttendance.map(a => {
      if (a.staffId === staffId) {
        return {
          ...a,
          shiftId: newShiftId,
          shiftName: matchedShift.name
        };
      }
      return a;
    });

    onUpdatePayroll({
      ...payroll,
      staffSummary: updatedSummary,
      dailyAttendance: updatedDaily,
      loans
    });
    showLocalToast(`Shift reassigned to "${matchedShift.name}" (${matchedShift.shiftType})`);
  };

  // 9. Mobile Punch Simulator
  const handleSimulateMobilePunch = (staffId, method = 'Face Scan (Android App)') => {
    const staff = staffSummary.find(s => s.staffId === staffId);
    if (!staff) return;

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const today = selectedDate;

    const existingIndex = dailyAttendance.findIndex(a => a.staffId === staffId && a.date === today);
    let updatedDaily;

    if (existingIndex >= 0) {
      const existing = dailyAttendance[existingIndex];
      const isPunchOut = existing.checkIn && existing.checkOut === '--:--';
      updatedDaily = dailyAttendance.map((a, idx) => {
        if (idx === existingIndex) {
          return {
            ...a,
            checkOut: isPunchOut ? timeStr : a.checkOut,
            hoursWorked: isPunchOut ? 8.5 : a.hoursWorked,
            overtime: isPunchOut ? '0.5 hrs' : a.overtime,
            punchMethod: method,
            locationVerified: true
          };
        }
        return a;
      });
      showLocalToast(`${isPunchOut ? 'Punch-Out' : 'Punch-In'} logged for ${staff.name} at ${timeStr}`);
    } else {
      const newPunch = {
        date: today,
        staffId: staff.staffId,
        name: staff.name,
        role: staff.role,
        employeeType: staff.employeeType || 'Office Staff',
        shiftId: staff.shiftId || 'SHIFT-GEN',
        shiftName: staff.shiftName || 'General Day Shift',
        status: 'Present',
        checkIn: timeStr,
        checkOut: '--:--',
        hoursWorked: 0,
        overtime: '0.0 hrs',
        punchMethod: method,
        device: 'Android Terminal Kiosk',
        location: 'Factory Floor (Unit 1)',
        locationVerified: true
      };
      updatedDaily = [newPunch, ...dailyAttendance];
      showLocalToast(`Instant Punch-In logged for ${staff.name} via ${method}`);
    }

    onUpdatePayroll({
      ...payroll,
      dailyAttendance: updatedDaily,
      loans
    });
  };

  // Filtered Daily Attendance Records
  const filteredDailyAttendance = dailyAttendance.filter(att => {
    if (att.date && att.date !== selectedDate) return false;
    if (typeFilter !== 'all') {
      const type = (att.employeeType || '').toLowerCase();
      if (typeFilter === 'office' && !type.includes('office')) return false;
      if (typeFilter === 'operator' && !type.includes('operator')) return false;
      if (typeFilter === 'karigar' && !type.includes('karigar') && !type.includes('artisan')) return false;
    }
    if (statusFilter !== 'all' && att.status !== statusFilter) return false;
    if (shiftFilter !== 'all' && att.shiftId !== shiftFilter) return false;
    return true;
  });

  // Month-wise analytics data generator
  const monthlyReportData = staffSummary.map(staff => {
    const shift = shifts.find(s => s.shiftId === staff.shiftId) || shifts[0];
    const workingDays = staff.workingDays || 26;
    const presentDays = staff.presentDays || (staff.staffId === 'USR-ADM-03' ? 25 : 26);
    const leavesTaken = staff.leavesTaken || (staff.staffId === 'USR-ADM-03' || staff.staffId === 'USR-PNC-01' ? 1 : 0);
    const lateDays = staff.staffId === 'USR-ADM-03' ? 3 : (staff.staffId === 'USR-PNC-01' ? 2 : (staff.staffId === 'USR-ADM-02' ? 2 : 0));
    const onTimeDays = Math.max(0, presentDays - lateDays);
    const overtimeHours = staff.overtimeHours || (staff.staffId === 'USR-PRN-01' ? 16 : (staff.staffId === 'USR-PNC-01' ? 12 : (staff.staffId === 'USR-ADM-02' ? 10 : (staff.staffId === 'USR-ADM-03' ? 8 : 0))));
    const otRate = staff.overtimeRatePerHour || shift.overtimeRatePerHour || 250;
    const otEarnings = overtimeHours * otRate;
    const punctualityScore = presentDays > 0 ? Math.round((onTimeDays / presentDays) * 100) : 100;
    const totalHoursWorked = (presentDays * 8) + overtimeHours;

    return {
      ...staff,
      shift,
      workingDays,
      presentDays,
      onTimeDays,
      lateDays,
      leavesTaken,
      overtimeHours,
      otRate,
      otEarnings,
      punctualityScore,
      totalHoursWorked
    };
  }).filter(item => {
    if (reportEmployeeId !== 'all' && item.staffId !== reportEmployeeId) return false;
    return true;
  });

  return (
    <div className="space-y-6 animate-fade-in text-slate-800">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-2xl flex items-center space-x-2 animate-bounce border border-slate-700">
          <span className="text-emerald-400 font-bold">✓</span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* SUB-HEADER / TAB NAVIGATION BAR WITH PROMINENT '+ ADD EMPLOYEE' BUTTON */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-xs shadow-xs">
            HR
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base font-bold text-slate-900">Attendance</h2>
            </div>
            <p className="text-[11px] text-slate-500">Today's attendance, punch register, shifts and staff loans. Salaries are worked out and paid in Monthly Payroll.</p>
          </div>
        </div>

        {/* Global Action Buttons */}
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => setActiveTab('employees')}
            className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs py-2 px-3.5 rounded-xl transition-all shadow-xs flex items-center space-x-1.5 cursor-pointer"
          >
            <span>Employees</span>
          </button>
          <button
            type="button"
            onClick={() => setShowGrantLoanModal(true)}
            className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs py-2 px-3.5 rounded-xl transition-all shadow-xs flex items-center space-x-1.5 cursor-pointer"
          >
            <span>💸</span>
            <span>Grant Loan / Advance</span>
          </button>
        </div>
      </div>


      {/* ========================================================================= */}
      {/* 1. ATTENDANCE & PAYROLL DASHBOARD TAB */}
      {/* ========================================================================= */}
      {(activeTab === 'attendance_dashboard' || activeTab === 'payroll') && (
        <div className="space-y-6 animate-fade-in">
          
          {/* TOP 6 METRICS STRIP */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            
            {/* 1. Total Workforce */}
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Staff</span>
              <div className="flex items-baseline justify-between mt-1.5">
                <span className="text-2xl font-bold text-slate-900 font-mono">{totalStaffCount}</span>
                <span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-medium">
                  {staffSummary.filter(s => s.employeeType === 'Office Staff').length} Off &bull; {staffSummary.filter(s => s.employeeType !== 'Office Staff').length} Shop
                </span>
              </div>
              <p className="text-[10px] text-slate-400 mt-1">Karigars &amp; operators enrolled</p>
            </div>

            {/* 2. Present Today */}
            <div className="bg-white border border-emerald-200/80 rounded-2xl p-4 shadow-xs bg-gradient-to-br from-white to-emerald-50/20">
              <span className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wider">Present Today</span>
              <div className="flex items-baseline justify-between mt-1.5">
                <span className="text-2xl font-bold text-emerald-700 font-mono">{presentCount}</span>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold">
                  {attendanceRate}% Present
                </span>
              </div>
              <p className="text-[10px] text-emerald-600 mt-1">{lateCount > 0 ? `${lateCount} Late Check-in` : 'All On-Time'}</p>
            </div>

            {/* 3. Absent / On Leave */}
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Absent / Leave</span>
              <div className="flex items-baseline justify-between mt-1.5">
                <span className="text-2xl font-bold text-rose-600 font-mono">{absentOrLeaveCount}</span>
                <span className="text-[10px] bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full font-medium">
                  {absentOrLeaveCount === 0 ? 'Full Presence' : 'Leave logged'}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 mt-1">Roster vacancy tracking</p>
            </div>

            {/* 4. Active Staff Loans & Advances */}
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Loans &amp; Advances</span>
              <div className="flex items-baseline justify-between mt-1.5">
                <span className="text-2xl font-bold text-indigo-700 font-mono">{activeLoans.length}</span>
                <span className="text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-full font-medium">
                  {formatCurrency(totalLoanBalance)} Bal
                </span>
              </div>
              <p className="text-[10px] text-slate-400 mt-1">EMI Due: {formatCurrency(monthlyEmiDue)}/mo</p>
            </div>


          </div>

          {/* SHIFT COVERAGE & FLOOR PRESENCE MATRIX */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Shift Coverage &amp; Machine Line Occupancy</h3>
                <p className="text-xs text-slate-500 mt-0.5">Real-time presence mapped against assigned production shifts (Daily Basis &amp; Monthly Basis)</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('shift_management')}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center space-x-1 cursor-pointer"
              >
                <span>Manage Shift Roster</span>
                <span>&rarr;</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
              {shifts.map(shift => {
                const assigned = calculatedStaffList.filter(s => s.shiftId === shift.shiftId);
                const assignedIds = assigned.map(s => s.staffId);
                const presentInShift = todaysAttendance.filter(a => assignedIds.includes(a.staffId) && a.checkIn).length;
                const coveragePercent = assigned.length > 0 ? Math.round((presentInShift / assigned.length) * 100) : 100;

                return (
                  <div key={shift.shiftId} className="border border-slate-200/80 rounded-xl p-3.5 bg-slate-50/50 hover:bg-slate-50 transition-colors">
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{shift.category}</span>
                        <h4 className="text-xs font-bold text-slate-900 mt-0.5">{shift.name}</h4>
                      </div>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md ${
                        shift.shiftType === 'Daily Basis' ? 'bg-amber-100 text-amber-800 border border-amber-200' : 'bg-blue-100 text-blue-800 border border-blue-200'
                      }`}>
                        {shift.shiftType || 'Monthly Basis'}
                      </span>
                    </div>

                    <div className="flex items-center space-x-2 text-[11px] text-slate-600 font-mono mt-2 bg-white px-2 py-1 rounded-lg border border-slate-200/60">
                      <span>🕒 {shift.startTime} &ndash; {shift.endTime}</span>
                      <span className="text-slate-300">|</span>
                      <span>OT: ₹{shift.overtimeRatePerHour}/h</span>
                    </div>

                    <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-200/60 text-xs">
                      <span className="text-slate-500">Manned:</span>
                      <span className="font-bold text-slate-900 font-mono">{presentInShift} / {assigned.length} Members ({coveragePercent}%)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* TWO-COLUMN SPLIT: LIVE FLOOR PUNCH FEED & PENDING PAYROLL QUEUE */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* LEFT (7 cols): Today's Live Attendance Feed */}
            <div className="lg:col-span-12 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center space-x-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <h3 className="text-sm font-bold text-slate-900">Today&apos;s Live Shop-Floor Attendance Feed</h3>
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('daily_attendance')}
                    className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer"
                  >
                    Edit Punches &rarr;
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto mt-3">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50 rounded-xl">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Staff &amp; Role</th>
                      <th className="py-2.5 px-3 font-semibold">Assigned Shift</th>
                      <th className="py-2.5 px-3 font-semibold">Check-In</th>
                      <th className="py-2.5 px-3 font-semibold">Punch Method</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Quick Mark</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {todaysAttendance.length === 0 && (
                      <tr><td colSpan="8" className="py-8 text-center text-slate-400 text-xs">Nobody has punched in yet today.</td></tr>
                    )}
                    {todaysAttendance.map(att => (
                      <tr key={att.staffId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">{att.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{att.role} &bull; {att.employeeType || 'Staff'}</div>
                        </td>
                        <td className="py-3 px-3">
                          <span className="text-[11px] font-medium text-slate-700">{att.shiftName}</span>
                        </td>
                        <td className="py-3 px-3 font-mono font-medium text-slate-800">
                          {att.checkIn || '--:--'}
                        </td>
                        <td className="py-3 px-3">
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                            (att.punchMethod || '').includes('Face')
                              ? 'bg-purple-50 text-purple-700 border border-purple-200'
                              : 'bg-blue-50 text-blue-700 border border-blue-200'
                          }`}>
                            {att.punchMethod || 'Face Scan'}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold uppercase ${
                            att.status === 'Present' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                            att.status === 'Late' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                            'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}>
                            {att.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right space-x-1 whitespace-nowrap">
                          <button
                            onClick={() => handleToggleAttendanceStatus(att.staffId, 'Present')}
                            className="text-[10px] bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded font-semibold cursor-pointer"
                            title="Mark Present"
                          >
                            Present
                          </button>
                          <button
                            onClick={() => handleToggleAttendanceStatus(att.staffId, 'Late')}
                            className="text-[10px] bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-2 py-0.5 rounded font-semibold cursor-pointer"
                            title="Mark Late"
                          >
                            Late
                          </button>
                          <button
                            onClick={() => handleToggleAttendanceStatus(att.staffId, 'Leave')}
                            className="text-[10px] bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2 py-0.5 rounded font-semibold cursor-pointer"
                            title="Mark Leave"
                          >
                            Leave
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>


          </div>

        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. DAILY PUNCH REGISTER TAB (WITH INSTANT INLINE CLICK-TO-EDIT TIMES) */}
      {/* ========================================================================= */}
      {activeTab === 'daily_attendance' && (
        <div className="space-y-6 animate-fade-in">
          
          {/* FILTER CONTROLS BAR */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {/* Date Selector */}
              <div className="flex items-center space-x-2">
                <label className="text-xs font-semibold text-slate-500">Date:</label>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-slate-50 border border-slate-200 text-xs rounded-xl px-3 py-1.5 font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              {/* Employee Type Filter */}
              <div className="flex items-center space-x-1 bg-slate-100 p-0.5 rounded-xl text-xs font-medium">
                <button
                  onClick={() => setTypeFilter('all')}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${typeFilter === 'all' ? 'bg-white shadow-2xs font-bold text-slate-900' : 'text-slate-600'}`}
                >
                  All Staff
                </button>
                <button
                  onClick={() => setTypeFilter('office')}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${typeFilter === 'office' ? 'bg-white shadow-2xs font-bold text-slate-900' : 'text-slate-600'}`}
                >
                  Office
                </button>
                <button
                  onClick={() => setTypeFilter('operator')}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${typeFilter === 'operator' ? 'bg-white shadow-2xs font-bold text-slate-900' : 'text-slate-600'}`}
                >
                  Operators
                </button>
                <button
                  onClick={() => setTypeFilter('karigar')}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${typeFilter === 'karigar' ? 'bg-white shadow-2xs font-bold text-slate-900' : 'text-slate-600'}`}
                >
                  Karigars
                </button>
              </div>

              {/* Shift Filter */}
              <select
                value={shiftFilter}
                onChange={(e) => setShiftFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 text-xs rounded-xl px-3 py-1.5 text-slate-700 focus:outline-none"
              >
                <option value="all">All Shifts</option>
                {shifts.map(sh => (
                  <option key={sh.shiftId} value={sh.shiftId}>{sh.name} ({sh.shiftType || 'Shift'})</option>
                ))}
              </select>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 text-xs rounded-xl px-3 py-1.5 text-slate-700 focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="Present">Present</option>
                <option value="Late">Late</option>
                <option value="Half-Day">Half-Day</option>
                <option value="Leave">Leave / Absent</option>
              </select>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => setShowAddEmployeeModal(true)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold px-3.5 py-1.5 rounded-xl border border-slate-200 transition-colors cursor-pointer"
              >
                + Add Employee
              </button>
              <button
                type="button"
                onClick={() => setShowManualPunchModal(true)}
                className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-3.5 py-1.5 rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                + Add Custom Punch
              </button>
            </div>
          </div>

          {/* ATTENDANCE TABLE WITH INSTANT CLICK-TO-EDIT TIMES */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  Daily Shift Attendance Register &mdash; {selectedDate}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  💡 <strong>Instant Edit</strong>: Click directly on any <strong>Check-In</strong> or <strong>Check-Out</strong> time to modify it inline. System auto-recalculates hours worked, overtime, and late status.
                </p>
              </div>
              <span className="text-xs text-slate-500 font-mono">
                {filteredDailyAttendance.length} records shown
              </span>
            </div>

            <div className="overflow-x-auto mt-4">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50 rounded-xl">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Staff Member</th>
                    <th className="py-3 px-4 font-semibold">Shift &amp; Wage Model</th>
                    <th className="py-3 px-4 font-semibold">Check-In (Click to Edit)</th>
                    <th className="py-3 px-4 font-semibold">Check-Out (Click to Edit)</th>
                    <th className="py-3 px-4 font-semibold">Hours Worked</th>
                    <th className="py-3 px-4 font-semibold">Overtime</th>
                    <th className="py-3 px-4 font-semibold">Punch Verification</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 text-right font-semibold">Quick Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDailyAttendance.map(att => {
                    const isEditingIn = editingPunch?.staffId === att.staffId && editingPunch?.field === 'checkIn';
                    const isEditingOut = editingPunch?.staffId === att.staffId && editingPunch?.field === 'checkOut';

                    return (
                      <tr key={att.staffId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900">{att.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{att.staffId} &bull; {att.role}</div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-900">{att.shiftName}</div>
                          <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
                            (att.employeeType || '').includes('Operator') ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700'
                          }`}>
                            {att.employeeType || 'Office Staff'}
                          </span>
                        </td>

                        {/* INSTANT EDIT CHECK-IN */}
                        <td className="py-3.5 px-4">
                          {isEditingIn ? (
                            <div className="flex items-center space-x-1.5 animate-fade-in">
                              <input
                                type="text"
                                defaultValue={att.checkIn === '--:--' ? '09:00 AM' : att.checkIn}
                                id={`editIn_${att.staffId}`}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    handleQuickEditPunch(att.staffId, 'checkIn', e.target.value);
                                  } else if (e.key === 'Escape') {
                                    setEditingPunch(null);
                                  }
                                }}
                                className="w-24 bg-white border-2 border-indigo-600 rounded-lg px-2 py-1 text-xs font-mono font-bold text-slate-900 focus:outline-none shadow-xs"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const val = document.getElementById(`editIn_${att.staffId}`).value;
                                  handleQuickEditPunch(att.staffId, 'checkIn', val);
                                }}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-2 py-1 rounded-lg cursor-pointer"
                                title="Save"
                              >
                                ✓
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPunch(null)}
                                className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs px-1.5 py-1 rounded-lg cursor-pointer"
                                title="Cancel"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <div
                              onClick={() => setEditingPunch({ staffId: att.staffId, field: 'checkIn', value: att.checkIn })}
                              className="group inline-flex items-center space-x-1.5 cursor-pointer py-1 px-2 rounded-lg hover:bg-indigo-50 border border-transparent hover:border-indigo-200 transition-all"
                              title="Click to edit Check-In time"
                            >
                              <span className="font-mono font-bold text-slate-800">{att.checkIn || '--:--'}</span>
                              <span className="opacity-0 group-hover:opacity-100 text-indigo-600 text-[10px] font-bold">✎ Edit</span>
                            </div>
                          )}
                        </td>

                        {/* INSTANT EDIT CHECK-OUT */}
                        <td className="py-3.5 px-4">
                          {isEditingOut ? (
                            <div className="flex items-center space-x-1.5 animate-fade-in">
                              <input
                                type="text"
                                defaultValue={att.checkOut === '--:--' ? '06:00 PM' : att.checkOut}
                                id={`editOut_${att.staffId}`}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    handleQuickEditPunch(att.staffId, 'checkOut', e.target.value);
                                  } else if (e.key === 'Escape') {
                                    setEditingPunch(null);
                                  }
                                }}
                                className="w-24 bg-white border-2 border-indigo-600 rounded-lg px-2 py-1 text-xs font-mono font-bold text-slate-900 focus:outline-none shadow-xs"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const val = document.getElementById(`editOut_${att.staffId}`).value;
                                  handleQuickEditPunch(att.staffId, 'checkOut', val);
                                }}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-2 py-1 rounded-lg cursor-pointer"
                                title="Save"
                              >
                                ✓
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPunch(null)}
                                className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs px-1.5 py-1 rounded-lg cursor-pointer"
                                title="Cancel"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <div
                              onClick={() => setEditingPunch({ staffId: att.staffId, field: 'checkOut', value: att.checkOut })}
                              className="group inline-flex items-center space-x-1.5 cursor-pointer py-1 px-2 rounded-lg hover:bg-indigo-50 border border-transparent hover:border-indigo-200 transition-all"
                              title="Click to edit Check-Out time"
                            >
                              <span className="font-mono font-bold text-slate-800">{att.checkOut || '--:--'}</span>
                              <span className="opacity-0 group-hover:opacity-100 text-indigo-600 text-[10px] font-bold">✎ Edit</span>
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 font-mono text-slate-700">
                          {att.hoursWorked ? `${att.hoursWorked} hrs` : '--'}
                        </td>

                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                          {att.overtime || '0.0 hrs'}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center space-x-1.5">
                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                              (att.punchMethod || '').includes('Face')
                                ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}>
                              {att.punchMethod || 'Face Scan'}
                            </span>
                            {att.locationVerified && (
                              <span className="text-[10px] text-emerald-600 font-bold" title={att.location || 'Factory GPS radius verified'}>
                                ✓ GPS
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-semibold uppercase ${
                            att.status === 'Present' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                            att.status === 'Late' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                            att.status === 'Half-Day' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                            'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}>
                            {att.status}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right space-x-1 whitespace-nowrap">
                          <button
                            onClick={() => handleToggleAttendanceStatus(att.staffId, 'Present')}
                            className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer"
                          >
                            Present
                          </button>
                          <button
                            onClick={() => handleToggleAttendanceStatus(att.staffId, 'Late')}
                            className="bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer"
                          >
                            Late
                          </button>
                          <button
                            onClick={() => handleToggleAttendanceStatus(att.staffId, 'Leave')}
                            className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer"
                          >
                            Leave
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* MANUAL OVERRIDE MODAL */}
          {showManualPunchModal && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
              <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="font-bold text-slate-900 text-base">Record Custom Punch</h3>
                  <button onClick={() => setShowManualPunchModal(false)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer">✕</button>
                </div>
                <div className="space-y-4 mt-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">Select Employee</label>
                    <select
                      id="manualStaffSelect"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800"
                    >
                      {staffSummary.map(s => (
                        <option key={s.staffId} value={s.staffId}>{s.name} ({s.role})</option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Check-In</label>
                      <input
                        type="text"
                        defaultValue="08:30 AM"
                        id="manualPunchIn"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Check-Out</label>
                      <input
                        type="text"
                        defaultValue="05:30 PM"
                        id="manualPunchOut"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowManualPunchModal(false)}
                      className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const selStaffId = document.getElementById('manualStaffSelect').value;
                        const inVal = document.getElementById('manualPunchIn').value;
                        const outVal = document.getElementById('manualPunchOut').value;
                        handleQuickEditPunch(selStaffId, 'checkIn', inVal);
                        handleQuickEditPunch(selStaffId, 'checkOut', outVal);
                        setShowManualPunchModal(false);
                      }}
                      className="px-4 py-2 text-xs font-bold bg-slate-900 text-white rounded-xl shadow-xs cursor-pointer"
                    >
                      Save Punch
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. SHIFT ROSTER & RULES (DAILY BASIS VS MONTHLY BASIS) */}
      {/* ========================================================================= */}
      {activeTab === 'shift_management' && (
        <div className="space-y-6 animate-fade-in">
          
          {/* MASTER SHIFTS LIST */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
              <div>
                <div className="flex items-center space-x-2">
                  <h3 className="font-bold text-slate-900 text-base">Factory Shift Master &amp; Wage Calculation Rules</h3>
                  <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                    Daily &amp; Monthly Types
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">Shifts can operate on either <strong>Daily Basis</strong> (calculated per day present) or <strong>Monthly Basis</strong> (fixed salary pro-rated across working days).</p>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAddEmployeeModal(true)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs py-2 px-3.5 rounded-xl border border-slate-200 transition-colors cursor-pointer"
                >
                  + Add Employee
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewShiftModal(true)}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs py-2 px-3.5 rounded-xl transition-colors cursor-pointer"
                >
                  + Define New Shift
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              {shifts.map(shift => {
                const assigned = calculatedStaffList.filter(s => s.shiftId === shift.shiftId);

                return (
                  <div key={shift.shiftId} className="border border-slate-200 rounded-2xl p-5 bg-gradient-to-br from-white to-slate-50/40 shadow-xs">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-md">
                            {shift.category}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                            shift.shiftType === 'Daily Basis'
                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                              : 'bg-blue-100 text-blue-800 border border-blue-200'
                          }`}>
                            {shift.shiftType || 'Monthly Basis'}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-slate-900 mt-2">{shift.name}</h4>
                        <span className="text-[11px] font-mono text-slate-400">{shift.shiftId}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-bold text-slate-900 font-mono">
                          {shift.startTime} &ndash; {shift.endTime}
                        </span>
                        <span className="block text-[10px] text-slate-500 font-mono">({shift.standardHours}h Net Work)</span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 mt-2.5">{shift.description}</p>

                    <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100 text-center">
                      <div className="bg-white p-2 rounded-xl border border-slate-200/60">
                        <span className="text-[10px] text-slate-400 block">Grace Window</span>
                        <span className="text-xs font-bold text-slate-800 font-mono">{shift.gracePeriodMinutes} mins</span>
                      </div>
                      <div className="bg-white p-2 rounded-xl border border-slate-200/60">
                        <span className="text-[10px] text-slate-400 block">Wage Model</span>
                        <span className="text-xs font-bold text-indigo-700 font-mono">
                          {shift.shiftType === 'Daily Basis' ? `₹${shift.dailyWage}/day` : 'Pro-rated / Mo'}
                        </span>
                      </div>
                      <div className="bg-white p-2 rounded-xl border border-slate-200/60">
                        <span className="text-[10px] text-slate-400 block">Overtime Rate</span>
                        <span className="text-xs font-bold text-emerald-700 font-mono">₹{shift.overtimeRatePerHour}/hr</span>
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="text-slate-500 font-medium">Assigned Team:</span>
                      <div className="flex items-center space-x-1">
                        {assigned.map(m => (
                          <span key={m.staffId} className="bg-slate-200 text-slate-800 font-bold text-[10px] px-2 py-0.5 rounded-full" title={`${m.name} (${m.role})`}>
                            {m.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* STAFF SHIFT ASSIGNMENT MATRIX */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Employee &amp; Karigar Shift Assignment Matrix</h3>
                <p className="text-xs text-slate-500 mt-0.5">Assign each member of the factory to their designated shift and wage model (Daily vs Monthly)</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddEmployeeModal(true)}
                className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3 py-1.5 rounded-xl cursor-pointer"
              >
                + Add Employee
              </button>
            </div>

            <div className="overflow-x-auto mt-3">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50 rounded-xl">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Staff Member</th>
                    <th className="py-3 px-4 font-semibold">Department</th>
                    <th className="py-3 px-4 font-semibold">Classification</th>
                    <th className="py-3 px-4 font-semibold">Assigned Shift</th>
                    <th className="py-3 px-4 font-semibold">Wage Model</th>
                    <th className="py-3 px-4 text-right font-semibold">Reassign Shift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {calculatedStaffList.map(staff => (
                    <tr key={staff.staffId} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{staff.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{staff.staffId} &bull; {staff.role}</div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 font-medium">{staff.department}</td>
                      <td className="py-3.5 px-4">
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                          (staff.employeeType || '').includes('Karigar')
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : (staff.employeeType || '').includes('Operator')
                            ? 'bg-blue-50 text-blue-800 border border-blue-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}>
                          {staff.employeeType || 'Office Staff'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900">
                        {staff.shiftName}
                      </td>
                      <td className="py-3.5 px-4 font-mono">
                        <span className="font-semibold text-slate-800">
                          {staff.wageType === 'Daily Basis' 
                            ? `₹${staff.dailyWage}/day (Daily Wage)`
                            : staff.wageType === 'Piece-Rate Basis'
                            ? `₹${staff.ratePerTag || 0.30}/tag (Piece-Rate)`
                            : `${formatCurrency(staff.monthlySalary)} / mo (Monthly)`}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <select
                          value={staff.shiftId}
                          onChange={(e) => handleAssignShift(staff.staffId, e.target.value)}
                          className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold rounded-lg px-2.5 py-1 text-slate-800 cursor-pointer"
                        >
                          {shifts.map(sh => (
                            <option key={sh.shiftId} value={sh.shiftId}>{sh.name} ({sh.shiftType || 'Shift'})</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* NEW SHIFT MODAL (WITH DAILY VS MONTHLY BASIS SELECTOR) */}
          {showNewShiftModal && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
              <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="font-bold text-slate-900 text-base">Define New Factory Shift</h3>
                  <button onClick={() => setShowNewShiftModal(false)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer">✕</button>
                </div>
                <div className="space-y-4 mt-4 text-xs">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Shift Name</label>
                    <input type="text" id="newShiftName" placeholder="e.g. Night Offset Press Shift" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2" />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Calculation Basis (PagarBook Rule)</label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex items-center space-x-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 cursor-pointer">
                        <input type="radio" name="newShiftType" value="Daily Basis" defaultChecked />
                        <span className="font-medium text-slate-900">☀️ Daily Basis (Per-Day Wage)</span>
                      </label>
                      <label className="flex items-center space-x-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 cursor-pointer">
                        <input type="radio" name="newShiftType" value="Monthly Basis" />
                        <span className="font-medium text-slate-900">📅 Monthly Basis (Salaried)</span>
                      </label>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Start Time</label>
                      <input type="text" id="newShiftStart" defaultValue="08:00 AM" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono" />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">End Time</label>
                      <input type="text" id="newShiftEnd" defaultValue="05:00 PM" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Daily Wage Rate (₹/day, if daily basis)</label>
                      <input type="number" id="newShiftDailyWage" defaultValue="1000" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono" />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Overtime Rate (₹/hr)</label>
                      <input type="number" id="newShiftOT" defaultValue="250" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono" />
                    </div>
                  </div>
                  <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                    <button onClick={() => setShowNewShiftModal(false)} className="px-3.5 py-2 text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer">Cancel</button>
                    <button
                      type="button"
                      onClick={() => {
                        const name = document.getElementById('newShiftName').value || 'Custom Shift';
                        const shiftTypeRadio = document.querySelector('input[name="newShiftType"]:checked')?.value || 'Daily Basis';
                        const newSh = {
                          shiftId: `SHIFT-${Date.now().toString().slice(-4)}`,
                          name: name,
                          shiftType: shiftTypeRadio,
                          category: 'Custom Production Line',
                          startTime: document.getElementById('newShiftStart').value || '08:00 AM',
                          endTime: document.getElementById('newShiftEnd').value || '05:00 PM',
                          standardHours: 8,
                          breakMinutes: 60,
                          gracePeriodMinutes: 15,
                          halfDayMinHours: 4.5,
                          dailyWage: Number(document.getElementById('newShiftDailyWage').value) || 1000,
                          overtimeRatePerHour: Number(document.getElementById('newShiftOT').value) || 250,
                          description: `${shiftTypeRadio} production shift`
                        };
                        onUpdatePayroll({
                          ...payroll,
                          shifts: [...shifts, newSh],
                          loans
                        });
                        setShowNewShiftModal(false);
                        showLocalToast(`Created shift "${name}" (${shiftTypeRadio})`);
                      }}
                      className="px-4 py-2 font-bold bg-slate-900 text-white rounded-xl shadow-xs cursor-pointer"
                    >
                      Save Shift
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>
      )}


      {/* ========================================================================= */}
      {/* 5. STAFF LOANS & ADVANCES EMI LEDGER (PAGARBOOK MODEL) */}
      {/* ========================================================================= */}
      {activeTab === 'staff_loans' && (
        <div className="space-y-6 animate-fade-in">
          
          {/* LOAN METRICS STRIP */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Total Disbursed</span>
              <span className="text-2xl font-black text-slate-900 font-mono mt-1 block">{formatCurrency(totalLoanPrincipal)}</span>
              <span className="text-[10px] text-slate-400 mt-1 block">{loans.length} staff loans recorded</span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-amber-200/80 shadow-xs bg-amber-50/20">
              <span className="text-[11px] font-bold text-amber-900 uppercase tracking-wider block">Balance Outstanding</span>
              <span className="text-2xl font-black text-amber-900 font-mono mt-1 block">{formatCurrency(totalLoanBalance)}</span>
              <span className="text-[10px] text-amber-700 mt-1 block">To be recovered from salaries</span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-emerald-200/80 shadow-xs bg-emerald-50/20">
              <span className="text-[11px] font-bold text-emerald-900 uppercase tracking-wider block">Recovered to Date</span>
              <span className="text-2xl font-black text-emerald-700 font-mono mt-1 block">{formatCurrency(totalLoanRepaid)}</span>
              <span className="text-[10px] text-emerald-600 mt-1 block">Via salary EMIs &amp; cash</span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">This Month&apos;s EMI</span>
                <span className="text-2xl font-black text-slate-900 font-mono mt-1 block">{formatCurrency(monthlyEmiDue)}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowGrantLoanModal(true)}
                className="w-full mt-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs py-2 rounded-xl transition-all shadow-xs cursor-pointer"
              >
                + Grant New Loan / Advance
              </button>
            </div>
          </div>

          {/* ACTIVE LOANS REGISTER TABLE */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Employee Loans &amp; Advance Salary Ledger</h3>
                <p className="text-xs text-slate-500 mt-0.5">Monthly EMIs are automatically deducted from the employee&apos;s payroll slip during salary disbursement.</p>
              </div>
              <span className="text-xs text-slate-500 font-mono">{loans.length} Loans active</span>
            </div>

            <div className="overflow-x-auto mt-4">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50 rounded-xl">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Loan ID &amp; Date</th>
                    <th className="py-3 px-4 font-semibold">Employee</th>
                    <th className="py-3 px-4 font-semibold">Reason</th>
                    <th className="py-3 px-4 font-semibold">Principal</th>
                    <th className="py-3 px-4 font-semibold">Monthly EMI</th>
                    <th className="py-3 px-4 font-semibold">Repaid</th>
                    <th className="py-3 px-4 font-semibold">Remaining Balance</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loans.map(loan => {
                    const percentRepaid = loan.principalAmount > 0 ? Math.round((loan.totalRepaid / loan.principalAmount) * 100) : 100;

                    return (
                      <tr key={loan.loanId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="font-mono font-bold text-slate-900 block">{loan.loanId}</span>
                          <span className="text-[10px] text-slate-400 font-mono">{loan.disbursedDate}</span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900">{loan.staffName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{loan.role} &bull; {loan.staffId}</div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 font-medium">
                          {loan.reason}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-sm">
                          {formatCurrency(loan.principalAmount)}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-amber-700">
                          {formatCurrency(loan.monthlyEmi)}/mo
                        </td>
                        <td className="py-3.5 px-4 font-mono text-emerald-700">
                          {formatCurrency(loan.totalRepaid)}
                          <span className="block text-[9px] text-slate-400 font-mono">({percentRepaid}%)</span>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                          {formatCurrency(loan.remainingBalance)}
                          <div className="w-20 bg-slate-100 rounded-full h-1.5 mt-1 overflow-hidden">
                            <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${percentRepaid}%` }}></div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase ${
                            loan.status === 'Active' ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}>
                            {loan.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                          {loan.status === 'Active' && (
                            <button
                              type="button"
                              onClick={() => setCollectingLoanEmi(loan)}
                              className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer"
                            >
                              💸 Record Repayment
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setViewingLoanLedger(loan)}
                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded-lg text-[10px] font-medium cursor-pointer"
                          >
                            📜 History
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* GRANT NEW LOAN MODAL */}
          {showGrantLoanModal && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
              <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="font-bold text-slate-900 text-base">Grant Loan or Salary Advance</h3>
                  <button onClick={() => setShowGrantLoanModal(false)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer">✕</button>
                </div>
                <div className="space-y-4 mt-4 text-xs">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Select Employee</label>
                    <select id="newLoanStaffId" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800">
                      {staffSummary.map(s => (
                        <option key={s.staffId} value={s.staffId}>{s.name} ({s.role} &bull; {s.department})</option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Loan / Advance Amount (₹)</label>
                      <input type="number" id="newLoanPrincipal" defaultValue="15000" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold" />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Monthly EMI Recovery (₹/mo)</label>
                      <input type="number" id="newLoanEmi" defaultValue="2000" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold" />
                    </div>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Reason / Purpose</label>
                    <input type="text" id="newLoanReason" defaultValue="Festival / Medical Advance" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2" />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Disbursal Date</label>
                    <input type="date" id="newLoanDate" defaultValue={new Date().toISOString().split('T')[0]} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono" />
                  </div>
                  <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                    <button onClick={() => setShowGrantLoanModal(false)} className="px-3.5 py-2 text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer">Cancel</button>
                    <button
                      type="button"
                      onClick={() => {
                        const sId = document.getElementById('newLoanStaffId').value;
                        const princ = document.getElementById('newLoanPrincipal').value;
                        const emi = document.getElementById('newLoanEmi').value;
                        const reas = document.getElementById('newLoanReason').value;
                        const dt = document.getElementById('newLoanDate').value;
                        handleGrantNewLoan({
                          staffId: sId,
                          principalAmount: princ,
                          monthlyEmi: emi,
                          reason: reas,
                          disbursedDate: dt
                        });
                      }}
                      className="px-4 py-2 font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-xs cursor-pointer"
                    >
                      Grant Loan
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* COLLECT MANUAL EMI MODAL */}
          {collectingLoanEmi && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
              <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="font-bold text-slate-900 text-base">Record Repayment</h3>
                  <button onClick={() => setCollectingLoanEmi(null)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer">✕</button>
                </div>
                <div className="space-y-4 mt-4 text-xs">
                  <div>
                    <span className="text-slate-500 block">Employee:</span>
                    <strong className="text-slate-900 text-sm">{collectingLoanEmi.staffName}</strong>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">Remaining Balance: {formatCurrency(collectingLoanEmi.remainingBalance)}</div>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Repayment Amount (₹)</label>
                    <input
                      type="number"
                      id="manualRepayAmt"
                      defaultValue={Math.min(collectingLoanEmi.monthlyEmi, collectingLoanEmi.remainingBalance)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-sm"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Payment Method / Note</label>
                    <input type="text" id="manualRepayNote" defaultValue="Direct Cash / UPI Repayment" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2" />
                  </div>
                  <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                    <button onClick={() => setCollectingLoanEmi(null)} className="px-3.5 py-2 text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer">Cancel</button>
                    <button
                      type="button"
                      onClick={() => {
                        const amt = document.getElementById('manualRepayAmt').value;
                        const note = document.getElementById('manualRepayNote').value;
                        handleRecordManualEmi(collectingLoanEmi.loanId, amt, note);
                      }}
                      className="px-4 py-2 font-bold bg-emerald-600 text-white rounded-xl shadow-xs cursor-pointer"
                    >
                      Confirm Repayment
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* VIEW LOAN HISTORY LEDGER MODAL */}
          {viewingLoanLedger && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
              <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">Loan Repayment Ledger</h3>
                    <span className="text-[11px] text-slate-500">{viewingLoanLedger.loanId} &bull; {viewingLoanLedger.staffName}</span>
                  </div>
                  <button onClick={() => setViewingLoanLedger(null)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer">✕</button>
                </div>
                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-center font-mono text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-sans">Principal</span>
                      <strong className="text-slate-900">{formatCurrency(viewingLoanLedger.principalAmount)}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-sans">Repaid</span>
                      <strong className="text-emerald-700">{formatCurrency(viewingLoanLedger.totalRepaid)}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-sans">Balance</span>
                      <strong className="text-amber-800">{formatCurrency(viewingLoanLedger.remainingBalance)}</strong>
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto">
                    <table className="w-full text-left text-xs text-slate-700">
                      <thead className="text-[10px] uppercase tracking-wider text-slate-500 bg-slate-50">
                        <tr>
                          <th className="py-2 px-3">#</th>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Method</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(viewingLoanLedger.repaymentHistory || []).map((rep, idx) => (
                          <tr key={idx}>
                            <td className="py-2 px-3 font-mono text-slate-400">{rep.emiNo || idx + 1}</td>
                            <td className="py-2 px-3 font-mono text-slate-600">{rep.date}</td>
                            <td className="py-2 px-3 text-slate-800">{rep.method || 'Salary Auto-Deduction'}</td>
                            <td className="py-2 px-3 font-mono font-bold text-emerald-700 text-right">+{formatCurrency(rep.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex justify-end">
                    <button onClick={() => setViewingLoanLedger(null)} className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold cursor-pointer">Close</button>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>
      )}



      {/* ========================================================================= */}
      {/* 8. GLOBAL 'ENROLL NEW STAFF MEMBER' MODAL */}
      {/* ========================================================================= */}
      {showAddEmployeeModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Enroll New Staff Member / Karigar</h3>
                <p className="text-xs text-slate-500">Adds employee to company directory, shift roster &amp; attendance payroll system</p>
              </div>
              <button onClick={() => setShowAddEmployeeModal(false)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer">✕</button>
            </div>

            <div className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Full Name *</label>
                  <input type="text" id="newEmpName" placeholder="e.g. Ramesh Patel" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Role / Designation *</label>
                  <input type="text" id="newEmpRole" placeholder="e.g. Cutting Master" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Employee Classification *</label>
                  <select id="newEmpType" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800">
                    <option value="Machine Operator">Machine Operator</option>
                    <option value="Office Staff">Office Staff (Salaried)</option>
                    <option value="Karigar (Production)">Karigar (Handwork / Piece-Rate)</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Department *</label>
                  <select id="newEmpDept" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800">
                    <option value="Paper Cutting Unit">Paper Cutting Unit</option>
                    <option value="Printing Unit">Printing Unit</option>
                    <option value="Punching &amp; Packing Unit">Punching &amp; Packing Unit</option>
                    <option value="Handwork &amp; Assembly Unit">Handwork &amp; Assembly Unit</option>
                    <option value="Operations &amp; Management">Operations &amp; Management</option>
                  </select>
                </div>
              </div>

              {/* Wage Calculation Model (PagarBook Rule: Daily vs Monthly vs Piece-Rate) */}
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-3">
                <span className="font-bold text-slate-900 block text-xs">Salary Calculation Type (PagarBook Rules)</span>
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex items-center space-x-1.5 bg-white p-2 rounded-xl border border-slate-200 cursor-pointer text-[11px]">
                    <input type="radio" name="empWageType" value="Daily Basis" defaultChecked />
                    <span className="font-semibold text-slate-800">☀️ Daily Basis</span>
                  </label>
                  <label className="flex items-center space-x-1.5 bg-white p-2 rounded-xl border border-slate-200 cursor-pointer text-[11px]">
                    <input type="radio" name="empWageType" value="Monthly Basis" />
                    <span className="font-semibold text-slate-800">📅 Monthly Basis</span>
                  </label>
                  <label className="flex items-center space-x-1.5 bg-white p-2 rounded-xl border border-slate-200 cursor-pointer text-[11px]">
                    <input type="radio" name="empWageType" value="Piece-Rate Basis" />
                    <span className="font-semibold text-slate-800">🏷️ Piece-Rate</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Base Wage / Salary (₹) *</label>
                    <input type="number" id="newEmpBaseRate" defaultValue="1000" placeholder="Daily rate or Monthly salary" className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold" />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">Daily rate (₹/day) or Monthly salary (₹/mo)</span>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Assigned Shift *</label>
                    <select id="newEmpShiftId" className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-medium">
                      {shifts.map(sh => (
                        <option key={sh.shiftId} value={sh.shiftId}>{sh.name} ({sh.shiftType || 'Shift'})</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Overtime Rate (₹/hr)</label>
                  <input type="number" id="newEmpOTRate" defaultValue="250" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Monthly Working Days</label>
                  <input type="number" id="newEmpWorkDays" defaultValue="26" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono" />
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button onClick={() => setShowAddEmployeeModal(false)} className="px-3.5 py-2 text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer">Cancel</button>
                <button
                  type="button"
                  onClick={() => {
                    const name = document.getElementById('newEmpName').value.trim();
                    const role = document.getElementById('newEmpRole').value.trim();
                    if (!name || !role) {
                      alert('Please enter employee name and role.');
                      return;
                    }
                    const empType = document.getElementById('newEmpType').value;
                    const dept = document.getElementById('newEmpDept').value;
                    const wageType = document.querySelector('input[name="empWageType"]:checked')?.value || 'Daily Basis';
                    const baseRate = Number(document.getElementById('newEmpBaseRate').value) || 0;
                    const shiftId = document.getElementById('newEmpShiftId').value;
                    const otRate = Number(document.getElementById('newEmpOTRate').value) || 250;
                    const workDays = Number(document.getElementById('newEmpWorkDays').value) || 26;

                    handleAddEmployeeSubmit({
                      name,
                      role,
                      employeeType: empType,
                      department: dept,
                      wageType,
                      monthlySalary: wageType === 'Monthly Basis' ? baseRate : 0,
                      dailyWage: wageType === 'Daily Basis' ? baseRate : 0,
                      ratePerTag: wageType === 'Piece-Rate Basis' ? 0.30 : 0,
                      shiftId,
                      overtimeRatePerHour: otRate,
                      workingDays: workDays
                    });
                  }}
                  className="px-4 py-2 font-bold bg-slate-900 text-white rounded-xl shadow-xs cursor-pointer"
                >
                  Enroll Employee
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

window.uBMS.AttendancePayrollSection = AttendancePayrollSection;
