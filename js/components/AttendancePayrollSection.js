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
  const { PageHeader, StaffSearch } = window.uBMS.ui;
  const [loanStaffId, setLoanStaffId] = React.useState('');
  const [punchStaffId, setPunchStaffId] = React.useState('');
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
  const [showGrantLoanModal, setShowGrantLoanModal] = React.useState(false);
  const [viewingLoanLedger, setViewingLoanLedger] = React.useState(null);
  const [collectingLoanEmi, setCollectingLoanEmi] = React.useState(null);
  const [toastMessage, setToastMessage] = React.useState(null);

  // Instant Inline Edit State for Punch Register
  // { staffId, field: 'checkIn' | 'checkOut', value }
  const [editingPunch, setEditingPunch] = React.useState(null);
  const [openPunches, setOpenPunches] = React.useState({}); // staffId -> all IN/OUT pairs shown

  // Month-wise Report Filters
  const [reportMonth, setReportMonth] = React.useState('2026-11');
  const [reportEmployeeId, setReportEmployeeId] = React.useState('all');
  const [viewingStaffCalendar, setViewingStaffCalendar] = React.useState(null);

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
          <span>{toastMessage}</span>
        </div>
      )}

      {/* DAILY ATTENDANCE: punches for one day, times editable inline */}
      {activeTab === 'daily_attendance' && (
        <div className="space-y-4 animate-fade-in">
          <PageHeader
            title="Daily Attendance"
            subtitle="Punches for one day. Click an IN or OUT time to correct it; hours, overtime and late status update by themselves."
            actions={<button type="button" onClick={() => setShowManualPunchModal(true)} className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3.5 py-1.5 rounded-xl shadow-xs transition-colors cursor-pointer">+ Add punch</button>}
          />

          {/* FILTER CONTROLS BAR */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {/* Date Selector */}
              <div className="flex items-center space-x-2">
                <label className="text-xs font-semibold text-slate-500">Date</label>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-white border border-slate-200 text-xs rounded-xl px-3 py-1.5 font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              {/* Employee Type Filter */}
              <div className="flex items-center space-x-1 bg-white border border-slate-200 p-0.5 rounded-xl text-xs font-medium">
                <button
                  onClick={() => setTypeFilter('all')}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${typeFilter === 'all' ? 'bg-white shadow-2xs font-bold text-slate-900' : 'text-slate-600'}`}
                >
                  Everyone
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

            <p className="text-xs text-slate-600">
              <b className="text-emerald-700">{presentCount}</b> present{lateCount > 0 ? <> &middot; <b className="text-amber-700">{lateCount}</b> late</> : null} &middot; <b className="text-rose-700">{absentOrLeaveCount}</b> absent or on leave &middot; {totalStaffCount} staff
            </p>
          </div>

          {/* ATTENDANCE TABLE WITH INSTANT CLICK-TO-EDIT TIMES */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="text-[12px] uppercase tracking-wider text-slate-500 bg-slate-50 rounded-xl">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Name</th>
                    <th className="py-3 px-4 font-semibold">Shift</th>
                    <th className="py-3 px-4 font-semibold">In</th>
                    <th className="py-3 px-4 font-semibold">Out</th>
                    <th className="py-3 px-4 font-semibold">Worked</th>
                    <th className="py-3 px-4 font-semibold">Overtime</th>
                    <th className="py-3 px-4 font-semibold">Punched by</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 text-right font-semibold">Mark as</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDailyAttendance.length === 0 && (
                    <tr><td colSpan={9} className="py-10 text-center text-slate-500">No punches for {formatDate ? formatDate(selectedDate) : selectedDate}.</td></tr>
                  )}
                  {filteredDailyAttendance.map(att => {
                    const isEditingIn = editingPunch?.staffId === att.staffId && editingPunch?.field === 'checkIn';
                    const isEditingOut = editingPunch?.staffId === att.staffId && editingPunch?.field === 'checkOut';
                    // several punches: IN times in the IN column, OUT times in the OUT column, one line per pair
                    const multi = Array.isArray(att.punches) && att.punches.length > 2;
                    const ptime = (x) => new Date(x.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }).toUpperCase();
                    const pairs = [];
                    if (multi) for (const x of att.punches) { if (x.type === 'in') pairs.push({ in: x, out: null }); else if (pairs.length && !pairs[pairs.length - 1].out) pairs[pairs.length - 1].out = x; }
                    const expanded = !!openPunches[att.staffId] || pairs.length <= 2;
                    const shownPairs = expanded ? pairs : [pairs[0], pairs[pairs.length - 1]]; // first and latest pair

                    return (
                      <tr key={att.staffId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900">{att.name}</div>
                          <div className="text-[12px] text-slate-500">{att.role}</div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-900">{att.shiftName}</div>
                          <span className={`text-[12px] font-bold px-1.5 py-0.2 rounded ${
                            (att.employeeType || '').includes('Operator') ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700'
                          }`}>
                            {att.employeeType || 'Office Staff'}
                          </span>
                        </td>

                        {/* INSTANT EDIT CHECK-IN */}
                        <td className="py-3.5 px-4 align-top">
                          {multi ? (
                            <div className="pt-1">
                              {shownPairs.map((pr, i) => <div key={i} className="h-6 flex items-center font-mono font-bold text-slate-800">{ptime(pr.in)}</div>)}
                              {pairs.length > 2 && <button type="button" onClick={() => setOpenPunches(o => ({ ...o, [att.staffId]: !o[att.staffId] }))} className="mt-0.5 text-[12px] font-semibold text-indigo-700 hover:underline">{openPunches[att.staffId] ? 'Show less ▴' : `+${pairs.length - 2} more ▾`}</button>}
                            </div>
                          ) : isEditingIn ? (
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
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPunch(null)}
                                className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs px-1.5 py-1 rounded-lg cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div
                              onClick={() => setEditingPunch({ staffId: att.staffId, field: 'checkIn', value: att.checkIn })}
                              className="group inline-flex items-center space-x-1.5 cursor-pointer py-1 px-2 rounded-lg hover:bg-indigo-50 border border-transparent hover:border-indigo-200 transition-all"
                              title="Click to edit Check-In time"
                            >
                              <span className="font-mono font-bold text-slate-800">{att.checkIn || '--:--'}</span>
                              <span className="opacity-0 group-hover:opacity-100 text-indigo-600 text-[12px] font-bold">Edit</span>
                            </div>
                          )}
                        </td>

                        {/* INSTANT EDIT CHECK-OUT */}
                        <td className="py-3.5 px-4 align-top">
                          {multi ? (
                            <div className="pt-1">
                              {shownPairs.map((pr, i) => <div key={i} className="h-6 flex items-center font-mono font-bold text-slate-800">{pr.out ? ptime(pr.out) : (att.date || selectedDate) === todayStr ? <span className="text-amber-700 font-sans text-xs">inside now</span> : <span className="text-rose-700 font-sans text-xs">no OUT</span>}</div>)}
                              {att.outsideMinutes ? <div className="text-[12px] text-rose-700 mt-0.5">{Math.floor(att.outsideMinutes / 60)}h {att.outsideMinutes % 60}m out, not paid</div> : null}
                            </div>
                          ) : isEditingOut ? (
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
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPunch(null)}
                                className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs px-1.5 py-1 rounded-lg cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div
                              onClick={() => setEditingPunch({ staffId: att.staffId, field: 'checkOut', value: att.checkOut })}
                              className="group inline-flex items-center space-x-1.5 cursor-pointer py-1 px-2 rounded-lg hover:bg-indigo-50 border border-transparent hover:border-indigo-200 transition-all"
                              title="Click to edit Check-Out time"
                            >
                              <span className="font-mono font-bold text-slate-800">{att.checkOut || '--:--'}</span>
                              <span className="opacity-0 group-hover:opacity-100 text-indigo-600 text-[12px] font-bold">Edit</span>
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
                            <span className={`text-[12px] px-2 py-0.5 rounded-full font-semibold ${
                              (att.punchMethod || '').includes('Face')
                                ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}>
                              {att.punchMethod || 'Face Scan'}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span className={`text-[12px] px-2.5 py-0.5 rounded-full font-semibold uppercase ${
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
                            className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-2 py-1 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer"
                          >
                            Present
                          </button>
                          <button
                            onClick={() => handleToggleAttendanceStatus(att.staffId, 'Late')}
                            className="bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-2 py-1 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer"
                          >
                            Late
                          </button>
                          <button
                            onClick={() => handleToggleAttendanceStatus(att.staffId, 'Leave')}
                            className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2 py-1 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer"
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
                  <h3 className="font-bold text-slate-900 text-base">Add a punch</h3>
                  <button onClick={() => setShowManualPunchModal(false)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer" aria-label="Close">&times;</button>
                </div>
                <div className="space-y-4 mt-4">
                  <div>
                    <StaffSearch label="Employee" people={staffSummary.map(s => ({ id: s.staffId, name: s.name, role: s.role }))} value={punchStaffId} onChange={setPunchStaffId} />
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
                        const selStaffId = punchStaffId;
                        if (!selStaffId) { alert('Choose the employee'); return; }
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
          
          <PageHeader
            title="Shifts"
            subtitle="Working hours, grace time and break for each shift. People are put on a shift in Employees."
            actions={<button type="button" onClick={() => setShowNewShiftModal(true)} className="bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs py-1.5 px-3.5 rounded-xl transition-colors cursor-pointer">+ New shift</button>}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {shifts.map(shift => {
              const assigned = calculatedStaffList.filter(s => s.shiftId === shift.shiftId);
              return (
                <div key={shift.shiftId} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{shift.name}</h3>
                      {shift.category && <p className="text-[12px] text-slate-500">{shift.category}</p>}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold text-slate-900 tabular-nums">{shift.startTime} &ndash; {shift.endTime}</div>
                      <div className="text-[12px] text-slate-500">{shift.standardHours} h of work</div>
                    </div>
                  </div>
                  {shift.description && <p className="text-xs text-slate-600 mt-2">{shift.description}</p>}
                  <dl className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
                    <dt className="text-slate-500">Grace time</dt><dd className="text-slate-900">{shift.gracePeriodMinutes || 0} min</dd>
                    <dt className="text-slate-500">Pay basis</dt><dd className="text-slate-900">{shift.shiftType === 'Daily Basis' ? `Daily wage${shift.dailyWage ? ` ₹${shift.dailyWage}/day` : ''}` : 'Monthly salary'}</dd>
                    {Number(shift.overtimeRatePerHour) > 0 && <><dt className="text-slate-500">Overtime rate</dt><dd className="text-slate-900">₹{shift.overtimeRatePerHour}/hour</dd></>}
                    <dt className="text-slate-500">Staff</dt><dd className="text-slate-900">{assigned.length ? assigned.map(m => m.name).join(', ') : <span className="text-slate-400">nobody yet</span>}</dd>
                  </dl>
                </div>
              );
            })}
          </div>

          {/* NEW SHIFT MODAL (WITH DAILY VS MONTHLY BASIS SELECTOR) */}
          {showNewShiftModal && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
              <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="font-bold text-slate-900 text-base">New shift</h3>
                  <button onClick={() => setShowNewShiftModal(false)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer" aria-label="Close">&times;</button>
                </div>
                <div className="space-y-4 mt-4 text-xs">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Shift Name</label>
                    <input type="text" id="newShiftName" placeholder="e.g. Night Offset Press Shift" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2" />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Pay basis</label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex items-center space-x-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 cursor-pointer">
                        <input type="radio" name="newShiftType" value="Daily Basis" defaultChecked />
                        <span className="font-medium text-slate-900">Daily wage</span>
                      </label>
                      <label className="flex items-center space-x-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 cursor-pointer">
                        <input type="radio" name="newShiftType" value="Monthly Basis" />
                        <span className="font-medium text-slate-900">Monthly salary</span>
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
          
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Staff loans</h3>
                <p className="text-xs text-slate-500 mt-0.5">Repaid by a fixed EMI cut from each month&apos;s salary.</p>
                {loans.length > 0 && (
                  <p className="text-xs text-slate-600 mt-2">
                    Lent <b className="text-slate-900">{formatCurrency(totalLoanPrincipal)}</b> &middot; repaid <b className="text-emerald-700">{formatCurrency(totalLoanRepaid)}</b> &middot; still due <b className="text-amber-700">{formatCurrency(totalLoanBalance)}</b> &middot; EMI this month <b className="text-slate-900">{formatCurrency(monthlyEmiDue)}</b>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowGrantLoanModal(true)}
                className="shrink-0 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs py-1.5 px-3.5 rounded-xl transition-colors cursor-pointer"
              >
                + New loan
              </button>
            </div>

            <div className="overflow-x-auto mt-4">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="text-[12px] uppercase tracking-wider text-slate-500 bg-slate-50 rounded-xl">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Name</th>
                    <th className="py-3 px-4 font-semibold">Given on</th>
                    <th className="py-3 px-4 font-semibold">Reason</th>
                    <th className="py-3 px-4 font-semibold text-right">Amount</th>
                    <th className="py-3 px-4 font-semibold text-right">EMI</th>
                    <th className="py-3 px-4 font-semibold text-right">Repaid</th>
                    <th className="py-3 px-4 font-semibold text-right">Still due</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loans.length === 0 && (
                    <tr><td colSpan={9} className="py-10 text-center text-slate-500">No staff loans.</td></tr>
                  )}
                  {loans.map(loan => {
                    const percentRepaid = loan.principalAmount > 0 ? Math.round((loan.totalRepaid / loan.principalAmount) * 100) : 100;

                    return (
                      <tr key={loan.loanId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{loan.staffName}</div>
                          <div className="text-[12px] text-slate-500">{loan.role}</div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">{formatDate ? formatDate(loan.disbursedDate) : loan.disbursedDate}</td>
                        <td className="py-3.5 px-4 text-slate-600">{loan.reason}</td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-slate-900">{formatCurrency(loan.principalAmount)}</td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-slate-900">{formatCurrency(loan.monthlyEmi)}</td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-emerald-700">
                          {formatCurrency(loan.totalRepaid)}
                          <span className="block text-[12px] text-slate-500">{percentRepaid}%</span>
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-slate-900">
                          {formatCurrency(loan.remainingBalance)}
                          <div className="w-20 ml-auto bg-slate-100 rounded-full h-1.5 mt-1 overflow-hidden">
                            <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${percentRepaid}%` }}></div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`text-[12px] px-2 py-0.5 rounded-full font-semibold ${
                            loan.status === 'Active' ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}>
                            {loan.status === 'Active' ? 'running' : 'closed'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                          {loan.status === 'Active' && (
                            <button
                              type="button"
                              onClick={() => setCollectingLoanEmi(loan)}
                              className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg text-[12px] font-bold cursor-pointer"
                            >
                              Record repayment
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setViewingLoanLedger(loan)}
                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer"
                          >
                            History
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
                  <h3 className="font-bold text-slate-900 text-base">New staff loan</h3>
                  <button onClick={() => setShowGrantLoanModal(false)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer" aria-label="Close">&times;</button>
                </div>
                <div className="space-y-4 mt-4 text-xs">
                  <div>
                    <StaffSearch label="Employee" people={staffSummary.map(s => ({ id: s.staffId, name: s.name, role: s.role }))} value={loanStaffId} onChange={setLoanStaffId} />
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
                        const sId = loanStaffId;
                        if (!sId) { alert('Choose the employee'); return; }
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
                  <h3 className="font-bold text-slate-900 text-base">Record repayment</h3>
                  <button onClick={() => setCollectingLoanEmi(null)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer" aria-label="Close">&times;</button>
                </div>
                <div className="space-y-4 mt-4 text-xs">
                  <div>
                    <span className="text-slate-500 block">Employee:</span>
                    <strong className="text-slate-900 text-sm">{collectingLoanEmi.staffName}</strong>
                    <div className="text-[12px] text-slate-400 font-mono mt-0.5">Remaining Balance: {formatCurrency(collectingLoanEmi.remainingBalance)}</div>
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
                    <h3 className="font-bold text-slate-900 text-base">Loan history</h3>
                    <span className="text-[12px] text-slate-500">{viewingLoanLedger.loanId} &bull; {viewingLoanLedger.staffName}</span>
                  </div>
                  <button onClick={() => setViewingLoanLedger(null)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer" aria-label="Close">&times;</button>
                </div>
                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-center font-mono text-xs">
                    <div>
                      <span className="text-[12px] text-slate-400 block font-sans">Principal</span>
                      <strong className="text-slate-900">{formatCurrency(viewingLoanLedger.principalAmount)}</strong>
                    </div>
                    <div>
                      <span className="text-[12px] text-slate-400 block font-sans">Repaid</span>
                      <strong className="text-emerald-700">{formatCurrency(viewingLoanLedger.totalRepaid)}</strong>
                    </div>
                    <div>
                      <span className="text-[12px] text-slate-400 block font-sans">Balance</span>
                      <strong className="text-amber-800">{formatCurrency(viewingLoanLedger.remainingBalance)}</strong>
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto">
                    <table className="w-full text-left text-xs text-slate-700">
                      <thead className="text-[12px] uppercase tracking-wider text-slate-500 bg-slate-50">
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



    </div>
  );
}

window.uBMS.AttendancePayrollSection = AttendancePayrollSection;
