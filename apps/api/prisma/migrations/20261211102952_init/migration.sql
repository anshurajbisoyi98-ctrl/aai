-- CreateEnum
CREATE TYPE "DepartmentKind" AS ENUM ('OPD', 'EMERGENCY', 'RADIOLOGY', 'WARD', 'ICU');

-- CreateEnum
CREATE TYPE "LoginRole" AS ENUM ('CLERK', 'TRIAGE_NURSE', 'NURSE', 'DOCTOR', 'WARD_INCHARGE', 'ADMINISTRATOR', 'MEDICAL_SUPERINTENDENT', 'IT', 'SYSADMIN');

-- CreateEnum
CREATE TYPE "DutyRole" AS ENUM ('TRIAGE_LEAD', 'DEPT_DUTY_INCHARGE', 'WARD_NURSE', 'HEAD_NURSE', 'CASUALTY_MO', 'DEPARTMENT_HEAD', 'DUTY_ADMIN', 'DUTY_MS', 'IT_ON_CALL');

-- CreateEnum
CREATE TYPE "AuthMethod" AS ENUM ('PIN', 'PASSWORD');

-- CreateEnum
CREATE TYPE "Tier" AS ENUM ('RED', 'AMBER', 'GREEN');

-- CreateEnum
CREATE TYPE "TierSource" AS ENUM ('RECORD', 'NURSE', 'DOCTOR');

-- CreateEnum
CREATE TYPE "VisitState" AS ENUM ('REGISTERED', 'AWAITING_TRIAGE', 'TRIAGED', 'WAITING_CONSULT', 'IN_CONSULT', 'DIAGNOSTICS', 'CLOSED', 'TRANSFERRED_TO_EMERGENCY', 'LEFT_WITHOUT_BEING_SEEN');

-- CreateEnum
CREATE TYPE "ReferralKind" AS ENUM ('SOS_ADMISSION', 'CONSULT');

-- CreateEnum
CREATE TYPE "Consciousness" AS ENUM ('A', 'C', 'V', 'P', 'U');

-- CreateEnum
CREATE TYPE "LabCode" AS ENUM ('NA', 'LACTATE');

-- CreateEnum
CREATE TYPE "LabSource" AS ENUM ('LIS', 'MANUAL', 'PHOTO_VERIFIED');

-- CreateEnum
CREATE TYPE "TicketPool" AS ENUM ('GENERAL', 'RESERVE');

-- CreateEnum
CREATE TYPE "EligibilityGroup" AS ENUM ('SOS_OR_RED', 'AMBER', 'CONTINUITY');

-- CreateEnum
CREATE TYPE "HoldStatus" AS ENUM ('HELD', 'USED', 'EXPIRED', 'RELEASED');

-- CreateEnum
CREATE TYPE "BedStatus" AS ENUM ('OCCUPIED', 'VACANT', 'CLEANING', 'RESERVED', 'OUT_OF_SERVICE');

-- CreateEnum
CREATE TYPE "AdmissionStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "RefusalReason" AS ENUM ('NO_BED_OF_TYPE', 'CLINICALLY_INAPPROPRIATE', 'NEEDS_OTHER_SPECIALTY', 'OTHER');

-- CreateEnum
CREATE TYPE "ProblemStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

-- CreateTable
CREATE TABLE "Department" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "DepartmentKind" NOT NULL,
    "dailyCapacity" INTEGER NOT NULL DEFAULT 0,
    "reservePct" INTEGER NOT NULL DEFAULT 20,
    "closeTime" TEXT NOT NULL DEFAULT '16:00',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Staff" (
    "id" UUID NOT NULL,
    "staffCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "loginRole" "LoginRole" NOT NULL,
    "departmentId" UUID,
    "pinHash" TEXT,
    "passwordHash" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "failedPinAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Device" (
    "id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "departmentId" UUID NOT NULL,
    "tokenBlockStart" INTEGER NOT NULL,
    "tokenBlockEnd" INTEGER NOT NULL,
    "secretHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Device_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffSession" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "staffId" UUID NOT NULL,
    "deviceId" UUID,
    "authMethod" "AuthMethod" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActivityAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),
    "endReason" TEXT,

    CONSTRAINT "StaffSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PinAttempt" (
    "id" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PinAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DutySession" (
    "id" UUID NOT NULL,
    "staffId" UUID NOT NULL,
    "dutyRole" "DutyRole" NOT NULL,
    "departmentId" UUID NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "DutySession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Patient" (
    "id" UUID NOT NULL,
    "uhid" TEXT,
    "abhaNumber" TEXT,
    "name" TEXT NOT NULL,
    "yearOfBirth" INTEGER NOT NULL,
    "sex" TEXT NOT NULL,
    "phone" TEXT,
    "preferredLanguage" TEXT NOT NULL DEFAULT 'or',
    "activeCancerTreatment" BOOLEAN NOT NULL DEFAULT false,
    "postOpUntil" TIMESTAMPTZ(3),
    "organFailure" BOOLEAN NOT NULL DEFAULT false,
    "provisional" BOOLEAN NOT NULL DEFAULT false,
    "mergedIntoId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUp" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "reviewDate" TEXT NOT NULL,
    "orderedBy" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Consent" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "givenAt" TIMESTAMPTZ(3),
    "withdrawnAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Consent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Referral" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "fromDepartmentId" UUID NOT NULL,
    "toDepartmentId" UUID NOT NULL,
    "kind" "ReferralKind" NOT NULL,
    "note" TEXT NOT NULL,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Visit" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "tokenNumber" INTEGER NOT NULL,
    "tokenCode" TEXT NOT NULL,
    "tokenDate" TEXT NOT NULL,
    "state" "VisitState" NOT NULL DEFAULT 'REGISTERED',
    "currentDepartmentId" UUID NOT NULL,
    "tier" "Tier" NOT NULL DEFAULT 'GREEN',
    "tierSource" "TierSource" NOT NULL DEFAULT 'RECORD',
    "triaged" BOOLEAN NOT NULL DEFAULT false,
    "priorityScore" INTEGER NOT NULL DEFAULT 0,
    "sendToNurseReason" TEXT,
    "firstDoctorReviewAt" TIMESTAMPTZ(3),
    "tierLoweredBy" UUID,
    "tierLoweredReason" TEXT,
    "deviceId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Visit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VisitEvent" (
    "id" UUID NOT NULL,
    "visitId" UUID NOT NULL,
    "fromState" "VisitState",
    "toState" "VisitState" NOT NULL,
    "departmentId" UUID NOT NULL,
    "actorStaffId" UUID,
    "deviceId" UUID,
    "reason" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "VisitEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TriageAssessment" (
    "id" UUID NOT NULL,
    "visitId" UUID NOT NULL,
    "nurseId" UUID NOT NULL,
    "rr" INTEGER NOT NULL,
    "spo2" INTEGER NOT NULL,
    "spo2Scale" INTEGER NOT NULL,
    "onOxygen" BOOLEAN NOT NULL,
    "sbp" INTEGER NOT NULL,
    "hr" INTEGER NOT NULL,
    "consciousness" "Consciousness" NOT NULL,
    "tempC" DECIMAL(4,1) NOT NULL,
    "news2Total" INTEGER NOT NULL,
    "news2AnySingle3" BOOLEAN NOT NULL,
    "signs" JSONB NOT NULL,
    "selfReportedPain" INTEGER,
    "painVerifiedByNurse" BOOLEAN,
    "overridesTriggered" TEXT[],
    "score" INTEGER NOT NULL,
    "tier" "Tier" NOT NULL,
    "rulesetVersion" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TriageAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabResult" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "visitId" UUID,
    "code" "LabCode" NOT NULL,
    "value" DECIMAL(8,2) NOT NULL,
    "unit" TEXT NOT NULL,
    "source" "LabSource" NOT NULL,
    "verifiedBy" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "LabResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyQuota" (
    "id" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "generalCapacity" INTEGER NOT NULL,
    "reserveCapacity" INTEGER NOT NULL,
    "continuityCap" INTEGER NOT NULL,
    "generalIssued" INTEGER NOT NULL DEFAULT 0,
    "reserveIssued" INTEGER NOT NULL DEFAULT 0,
    "continuityIssued" INTEGER NOT NULL DEFAULT 0,
    "overCapIssued" INTEGER NOT NULL DEFAULT 0,
    "reserveReleasedAt" TIMESTAMPTZ(3),

    CONSTRAINT "DailyQuota_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" UUID NOT NULL,
    "visitId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "pool" "TicketPool" NOT NULL,
    "eligibilityGroup" "EligibilityGroup",
    "eligibilityReason" TEXT,
    "overCap" BOOLEAN NOT NULL DEFAULT false,
    "issuedBy" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RadiologyHold" (
    "id" UUID NOT NULL,
    "ticketId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "overCap" BOOLEAN NOT NULL DEFAULT false,
    "status" "HoldStatus" NOT NULL DEFAULT 'HELD',

    CONSTRAINT "RadiologyHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bed" (
    "id" UUID NOT NULL,
    "wardId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" "BedStatus" NOT NULL DEFAULT 'VACANT',
    "updatedBy" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdmissionRequest" (
    "id" UUID NOT NULL,
    "visitId" UUID NOT NULL,
    "toDepartmentId" UUID NOT NULL,
    "requestedBy" UUID NOT NULL,
    "status" "AdmissionStatus" NOT NULL DEFAULT 'PENDING',
    "decidedBy" UUID,
    "refusalReason" "RefusalReason",
    "note" TEXT,
    "flaggedMismatch" BOOLEAN NOT NULL DEFAULT false,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AdmissionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Room" (
    "id" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "qrCode" TEXT NOT NULL,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoomSession" (
    "id" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "scheduledStaffId" UUID,
    "scheduledStart" TIMESTAMPTZ(3) NOT NULL,
    "openedAt" TIMESTAMPTZ(3),
    "openedBy" UUID,
    "delayReason" TEXT,
    "escalationLevel" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RoomSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Escalation" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "subjectType" TEXT NOT NULL,
    "subjectId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "level" INTEGER NOT NULL,
    "targetDutyRole" TEXT NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "firedAt" TIMESTAMPTZ(3),
    "resolvedStaffId" UUID,
    "roleUnfilled" BOOLEAN NOT NULL DEFAULT false,
    "causedById" UUID,
    "acknowledgedBy" UUID,
    "acknowledgedAt" TIMESTAMPTZ(3),
    "resolutionNote" TEXT,
    "cancelledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Escalation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProblemReport" (
    "id" UUID NOT NULL,
    "screen" TEXT NOT NULL,
    "departmentId" UUID,
    "errorDetail" TEXT NOT NULL,
    "fallbackPassCode" TEXT NOT NULL,
    "status" "ProblemStatus" NOT NULL DEFAULT 'OPEN',
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProblemReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorStaffId" UUID,
    "actorRole" TEXT NOT NULL,
    "deviceId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "key" TEXT NOT NULL,
    "staffId" UUID,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "responseStatus" INTEGER,
    "responseBody" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "WorkerHeartbeat" (
    "name" TEXT NOT NULL,
    "beatAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WorkerHeartbeat_pkey" PRIMARY KEY ("name")
);

-- CreateIndex
CREATE UNIQUE INDEX "Department_code_key" ON "Department"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Staff_staffCode_key" ON "Staff"("staffCode");

-- CreateIndex
CREATE INDEX "Device_departmentId_idx" ON "Device"("departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffSession_tokenHash_key" ON "StaffSession"("tokenHash");

-- CreateIndex
CREATE INDEX "StaffSession_deviceId_endedAt_idx" ON "StaffSession"("deviceId", "endedAt");

-- CreateIndex
CREATE INDEX "PinAttempt_deviceId_at_idx" ON "PinAttempt"("deviceId", "at");

-- CreateIndex
CREATE INDEX "DutySession_dutyRole_departmentId_endedAt_idx" ON "DutySession"("dutyRole", "departmentId", "endedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_uhid_key" ON "Patient"("uhid");

-- CreateIndex
CREATE INDEX "Patient_phone_idx" ON "Patient"("phone");

-- CreateIndex
CREATE INDEX "FollowUp_patientId_departmentId_reviewDate_idx" ON "FollowUp"("patientId", "departmentId", "reviewDate");

-- CreateIndex
CREATE INDEX "Referral_patientId_active_idx" ON "Referral"("patientId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "Visit_tokenCode_key" ON "Visit"("tokenCode");

-- CreateIndex
CREATE INDEX "Visit_currentDepartmentId_state_idx" ON "Visit"("currentDepartmentId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "Visit_tokenDate_tokenNumber_key" ON "Visit"("tokenDate", "tokenNumber");

-- CreateIndex
CREATE INDEX "VisitEvent_visitId_at_idx" ON "VisitEvent"("visitId", "at");

-- CreateIndex
CREATE INDEX "LabResult_patientId_code_at_idx" ON "LabResult"("patientId", "code", "at");

-- CreateIndex
CREATE UNIQUE INDEX "DailyQuota_departmentId_date_key" ON "DailyQuota"("departmentId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Bed_wardId_label_key" ON "Bed"("wardId", "label");

-- CreateIndex
CREATE UNIQUE INDEX "Room_qrCode_key" ON "Room"("qrCode");

-- CreateIndex
CREATE UNIQUE INDEX "Room_departmentId_label_key" ON "Room"("departmentId", "label");

-- CreateIndex
CREATE INDEX "Escalation_firedAt_cancelledAt_dueAt_idx" ON "Escalation"("firedAt", "cancelledAt", "dueAt");

-- CreateIndex
CREATE INDEX "Escalation_subjectType_subjectId_idx" ON "Escalation"("subjectType", "subjectId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_at_idx" ON "AuditLog"("entityType", "entityId", "at");

-- CreateIndex
CREATE INDEX "AuditLog_at_idx" ON "AuditLog"("at");

-- AddForeignKey
ALTER TABLE "Staff" ADD CONSTRAINT "Staff_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Device" ADD CONSTRAINT "Device_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffSession" ADD CONSTRAINT "StaffSession_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffSession" ADD CONSTRAINT "StaffSession_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DutySession" ADD CONSTRAINT "DutySession_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DutySession" ADD CONSTRAINT "DutySession_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitEvent" ADD CONSTRAINT "VisitEvent_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TriageAssessment" ADD CONSTRAINT "TriageAssessment_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResult" ADD CONSTRAINT "LabResult_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadiologyHold" ADD CONSTRAINT "RadiologyHold_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bed" ADD CONSTRAINT "Bed_wardId_fkey" FOREIGN KEY ("wardId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdmissionRequest" ADD CONSTRAINT "AdmissionRequest_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoomSession" ADD CONSTRAINT "RoomSession_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
