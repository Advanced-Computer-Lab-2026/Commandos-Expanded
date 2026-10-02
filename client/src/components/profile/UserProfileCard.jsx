import React from 'react';

export default function UserProfileCard({ profile }) {
  if (!profile) return null;

  const isStudent = profile.role === 'Normal Student' || profile.role === 'Advising Student';
  const isProbation = profile.academicStanding === 'Probation';

  const getInitials = (name) => {
    if (!name) return 'U';
    return name
      .split(' ')
      .map((part) => part[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
  };

  return (
    <div style={styles.card}>
      {/* Profile Header */}
      <div style={styles.header}>
        <div style={styles.avatar}>{getInitials(profile.fullName)}</div>
        <div style={styles.headerText}>
          <h2 style={styles.fullName}>{profile.fullName}</h2>
          <p style={styles.email}>{profile.email}</p>
          <div style={styles.badgeRow}>
            <span style={styles.roleBadge}>{profile.role}</span>
            <span
              style={{
                ...styles.statusBadge,
                backgroundColor: profile.isActive ? '#ecfdf5' : '#fef2f2',
                color: profile.isActive ? '#065f46' : '#991b1b',
              }}
            >
              {profile.isActive ? 'Active Account' : 'Inactive Account'}
            </span>
          </div>
        </div>
      </div>

      <hr style={styles.divider} />

      {/* Profile Details Grid */}
      <div style={styles.grid}>
        <div style={styles.fieldItem}>
          <span style={styles.fieldLabel}>Full Name</span>
          <span style={styles.fieldValue}>{profile.fullName}</span>
        </div>

        <div style={styles.fieldItem}>
          <span style={styles.fieldLabel}>GUC Email</span>
          <span style={styles.fieldValue}>{profile.email}</span>
        </div>

        <div style={styles.fieldItem}>
          <span style={styles.fieldLabel}>System Role</span>
          <span style={styles.fieldValue}>{profile.role}</span>
        </div>

        {/* Student-Specific Attributes */}
        {isStudent && (
          <>
            <div style={styles.fieldItem}>
              <span style={styles.fieldLabel}>Student ID</span>
              <span style={styles.fieldValue}>{profile.studentId}</span>
            </div>

            <div style={styles.fieldItem}>
              <span style={styles.fieldLabel}>Student Type</span>
              <span style={styles.fieldValue}>{profile.studentType}</span>
            </div>

            <div style={styles.fieldItem}>
              <span style={styles.fieldLabel}>Faculty / Major</span>
              <span style={styles.fieldValue}>
                {profile.faculty} - {profile.major}
              </span>
            </div>

            <div style={styles.fieldItem}>
              <span style={styles.fieldLabel}>Current Semester</span>
              <span style={styles.fieldValue}>Semester {profile.currentSemester}</span>
            </div>

            <div style={styles.fieldItem}>
              <span style={styles.fieldLabel}>Academic Standing</span>
              <span
                style={{
                  ...styles.standingBadge,
                  backgroundColor: isProbation ? '#fef2f2' : '#ecfdf5',
                  color: isProbation ? '#991b1b' : '#065f46',
                  borderColor: isProbation ? '#f87171' : '#6ee7b7',
                }}
              >
                {profile.academicStanding}
              </span>
            </div>

            <div style={styles.fieldItem}>
              <span style={styles.fieldLabel}>Schedule Status</span>
              <span style={styles.workflowBadge}>{profile.scheduleStatus}</span>
            </div>

            <div style={{ ...styles.fieldItem, gridColumn: 'span 2' }}>
              <span style={styles.fieldLabel}>Assigned Academic Advisor</span>
              <span style={styles.fieldValue}>
                {profile.assignedAdvisor ? (
                  <>
                    <strong>{profile.assignedAdvisor.fullName}</strong> (
                    <a
                      href={`mailto:${profile.assignedAdvisor.email}`}
                      style={styles.advisorLink}
                    >
                      {profile.assignedAdvisor.email}
                    </a>
                    )
                  </>
                ) : (
                  <span style={{ color: '#6b7280', fontStyle: 'italic' }}>
                    No Advisor Assigned
                  </span>
                )}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const styles = {
  card: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)',
    border: '1px solid #e5e7eb',
    padding: '32px',
    maxWidth: '800px',
    margin: '0 auto',
    fontFamily: 'system-ui, -apple-system, sans-serif',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: '24px',
  },
  avatar: {
    width: '72px',
    height: '72px',
    borderRadius: '50%',
    backgroundColor: '#1e3a8a',
    color: '#ffffff',
    fontSize: '26px',
    fontWeight: 'bold',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerText: {
    flex: 1,
  },
  fullName: {
    fontSize: '24px',
    fontWeight: '700',
    color: '#111827',
    margin: '0 0 4px 0',
  },
  email: {
    fontSize: '14px',
    color: '#4b5539',
    margin: '0 0 12px 0',
  },
  badgeRow: {
    display: 'flex',
    gap: '8px',
    flexWrap: 'wrap',
  },
  roleBadge: {
    display: 'inline-block',
    padding: '4px 12px',
    backgroundColor: '#e0e7ff',
    color: '#3730a3',
    borderRadius: '9999px',
    fontSize: '12px',
    fontWeight: '600',
  },
  statusBadge: {
    display: 'inline-block',
    padding: '4px 12px',
    borderRadius: '9999px',
    fontSize: '12px',
    fontWeight: '600',
  },
  divider: {
    border: 'none',
    borderTop: '1px solid #e5e7eb',
    margin: '24px 0',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: '20px',
  },
  fieldItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  fieldLabel: {
    fontSize: '12px',
    fontWeight: '600',
    textTransform: 'uppercase',
    color: '#6b7280',
    letterSpacing: '0.05em',
  },
  fieldValue: {
    fontSize: '15px',
    color: '#1f2937',
    fontWeight: '500',
  },
  standingBadge: {
    display: 'inline-block',
    padding: '4px 10px',
    border: '1px solid',
    borderRadius: '6px',
    fontSize: '13px',
    fontWeight: '600',
    width: 'fit-content',
  },
  workflowBadge: {
    display: 'inline-block',
    padding: '4px 10px',
    backgroundColor: '#f3f4f6',
    color: '#374151',
    borderRadius: '6px',
    fontSize: '13px',
    fontWeight: '600',
    width: 'fit-content',
  },
  advisorLink: {
    color: '#2563eb',
    textDecoration: 'none',
  },
};