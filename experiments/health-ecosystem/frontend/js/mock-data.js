export const DEMO_USERS = {
  patient: {
    id: "user-patient-01",
    role: "patient",
    display_name: "Aarav Demo (Fictional)",
    is_simulated: 1
  },
  doctor: {
    id: "user-doctor-01",
    role: "doctor",
    display_name: "Dr. Meera Demo (Fictional)",
    is_simulated: 1
  },
  hospital: {
    id: "user-hospital-01",
    role: "hospital",
    display_name: "Pokhara Demo Hospital (Fictional)",
    is_simulated: 1
  },
  pharmacy: {
    id: "user-pharmacy-01",
    role: "pharmacy",
    display_name: "Lakeview Demo Pharmacy (Fictional)",
    is_simulated: 1
  }
};

export function createInitialMockState() {
  return {
    patient_profile: {
      user_id: "user-patient-01",
      blood_group: "O+",
      critical_allergies: ["Penicillin (severe)"],
      emergency_contact: "98000-00000 (Fictional)",
      consent_doctor_access: 0,
      consent_hospital_emergency: 0,
      updated_at: "2026-12-19T03:45:00Z"
    },
    ambulance_requests: [
      {
        id: "amb-001",
        patient_id: "user-patient-01",
        hospital_id: null,
        pickup_area: "Lakeside Gate B (Sample)",
        note: "Demo request for workflow testing only.",
        status: "pending",
        is_simulated: 1,
        created_at: "2026-12-19T03:30:00Z",
        updated_at: "2026-12-19T03:30:00Z"
      }
    ],
    blood_events: [
      {
        id: "blood-001",
        hospital_id: "user-hospital-01",
        title: "Community Blood Drive (Sample)",
        location: "Main Hall, Demo Hospital",
        event_date: "2026-12-28",
        blood_groups_needed: ["O+", "A+", "B-"],
        status: "open",
        created_at: "2026-12-18T10:00:00Z"
      },
      {
        id: "blood-002",
        hospital_id: "user-hospital-01",
        title: "Winter Donor Camp (Sample)",
        location: "Town Square Tent B",
        event_date: "2027-01-05",
        blood_groups_needed: ["O-", "AB+"],
        status: "open",
        created_at: "2026-12-18T12:00:00Z"
      }
    ],
    blood_rsvps: [],
    appointments: [
      {
        id: "appt-001",
        patient_id: "user-patient-01",
        doctor_id: null,
        reason: "Routine follow-up check (demo)",
        preferred_date: "2026-12-24",
        status: "pending",
        doctor_note: "",
        created_at: "2026-12-19T02:15:00Z",
        updated_at: "2026-12-19T02:15:00Z"
      }
    ],
    medicine_orders: [
      {
        id: "med-001",
        patient_id: "user-patient-01",
        doctor_id: null,
        pharmacy_id: null,
        item_name: "Cetirizine 10mg (Demo)",
        quantity: 1,
        requires_doctor_approval: 1,
        status: "pending_doctor",
        doctor_note: "",
        created_at: "2026-12-19T02:20:00Z",
        updated_at: "2026-12-19T02:20:00Z"
      },
      {
        id: "med-002",
        patient_id: "user-patient-01",
        doctor_id: "user-doctor-01",
        pharmacy_id: null,
        item_name: "ORS Electrolyte Pack (Demo)",
        quantity: 3,
        requires_doctor_approval: 1,
        status: "approved",
        doctor_note: "Approved in demo data.",
        created_at: "2026-12-18T08:00:00Z",
        updated_at: "2026-12-18T09:00:00Z"
      }
    ],
    audit_logs: []
  };
}