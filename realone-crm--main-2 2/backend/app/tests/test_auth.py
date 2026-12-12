import pytest
from app.models.lead import Lead
from app.models.activity import LeadActivity
from app.models.user import User, UserRole, ApprovalStatus
from app.core.security import create_access_token


def test_public_registration_creates_pending_account(client, db):
    payload = {
        "full_name": "New Candidate",
        "email": "candidate@example.com",
        "password": "SecurePassword123!",
        "confirm_password": "SecurePassword123!",
    }
    response = client.post("/api/v1/auth/register", json=payload)
    assert response.status_code == 201
    data = response.json()
    assert data["role"] == "agent"
    assert data["approval_status"] == "pending"
    assert data["email"] == "candidate@example.com"

    # Verify directly in DB
    user = db.query(User).filter(User.email == "candidate@example.com").first()
    assert user is not None
    assert user.role == UserRole.AGENT.value
    assert user.approval_status == ApprovalStatus.PENDING.value


def test_public_registration_cannot_self_assign_admin(client, db):
    payload = {
        "full_name": "Attacker",
        "email": "attacker@example.com",
        "password": "SecurePassword123!",
        "confirm_password": "SecurePassword123!",
        "role": "admin",  # Attacker attempts privilege escalation
    }
    response = client.post("/api/v1/auth/register", json=payload)
    assert response.status_code == 201
    data = response.json()
    # Must strictly be assigned agent role regardless of payload
    assert data["role"] == "agent"
    assert data["approval_status"] == "pending"


def test_pending_user_cannot_login_or_access_crm(client, pending_user):
    # Attempt login
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": pending_user.email, "password": "Password123!"},
    )
    assert login_resp.status_code == 403
    assert "pending approval" in login_resp.json()["detail"].lower()

    # Attempt direct token access
    token = create_access_token(subject=pending_user.id, role=pending_user.role)
    leads_resp = client.get(
        "/api/v1/leads",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert leads_resp.status_code == 403
    assert "pending approval" in leads_resp.json()["detail"].lower()


def test_admin_approval_grants_agent_role(client, admin_token, pending_user, db):
    # Admin approves pending user
    response = client.put(
        f"/api/v1/users/{pending_user.id}/approval",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"action": "approve"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["approval_status"] == "approved"
    assert data["role"] == "agent"

    # Now the approved user can log in
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": pending_user.email, "password": "Password123!"},
    )
    assert login_resp.status_code == 200
    assert "access_token" in login_resp.json()


def test_deactivated_account_loses_access(client, deactivated_user, db):
    # Deactivated user cannot log in
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": deactivated_user.email, "password": "Password123!"},
    )
    assert login_resp.status_code == 403
    assert "deactivated" in login_resp.json()["detail"].lower()

    # Existing active token also gets rejected
    token = create_access_token(subject=deactivated_user.id, role=deactivated_user.role)
    leads_resp = client.get(
        "/api/v1/leads",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert leads_resp.status_code == 403
    assert "deactivated" in leads_resp.json()["detail"].lower()


def test_rejected_user_shows_access_denied_and_can_reapply(client, admin_token, pending_user, db):
    # 1. Admin rejects the pending user
    rej_resp = client.put(
        f"/api/v1/users/{pending_user.id}/approval",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"action": "reject"},
    )
    assert rej_resp.status_code == 200
    assert rej_resp.json()["approval_status"] == "rejected"
    assert rej_resp.json()["is_active"] is False

    # 2. When the rejected user tries to log in, it must show Access Denied
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": pending_user.email, "password": "Password123!"},
    )
    assert login_resp.status_code == 403
    error_detail = login_resp.json()["detail"].lower()
    assert "access denied" in error_detail
    assert "rejected" in error_detail
    assert "try again" in error_detail

    # 3. Rejected user tries to re-apply for access via registration endpoint
    reapply_resp = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Updated Candidate Name",
            "email": pending_user.email,
            "password": "NewSecurePassword123!",
            "confirm_password": "NewSecurePassword123!",
        },
    )
    assert reapply_resp.status_code == 201
    assert reapply_resp.json()["approval_status"] == "pending"
    assert reapply_resp.json()["is_active"] is False


def test_cannot_activate_unapproved_or_rejected_agent(client, admin_token, pending_user):
    # Cannot activate a pending user
    act_resp = client.put(
        f"/api/v1/users/{pending_user.id}/status",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"is_active": True},
    )
    assert act_resp.status_code == 400
    assert "cannot activate" in act_resp.json()["detail"].lower()

    # Reject user
    client.put(
        f"/api/v1/users/{pending_user.id}/approval",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"action": "reject"},
    )

    # Cannot activate a rejected user
    act_resp2 = client.put(
        f"/api/v1/users/{pending_user.id}/status",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"is_active": True},
    )
    assert act_resp2.status_code == 400
    assert "cannot activate" in act_resp2.json()["detail"].lower()


def test_rejected_agent_never_in_active_agents_list(client, admin_token, pending_user):
    # Reject user
    client.put(
        f"/api/v1/users/{pending_user.id}/approval",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"action": "reject"},
    )

    # Fetch active agents
    agents_resp = client.get(
        "/api/v1/users/agents",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert agents_resp.status_code == 200
    agent_ids = [a["id"] for a in agents_resp.json()]
    assert pending_user.id not in agent_ids


def test_transfer_ownership_removes_all_users_preserves_leads_and_allows_first_claim(
    client, admin_token, admin_user, agent1_user, pending_user, db
):
    # Create a lead and activity assigned to agent1 / created by admin
    lead = Lead(
        full_name="Preserved Lead",
        phone="+15551112222",
        email="preserved@example.com",
        source="Facebook Lead Ads",
        assigned_agent_id=agent1_user.id,
        created_by=admin_user.id,
        status="New",
    )
    db.add(lead)
    db.flush()
    activity = LeadActivity(
        lead_id=lead.id,
        actor_id=admin_user.id,
        activity_type="LEAD_CREATED",
        description="Lead created before transfer",
    )
    db.add(activity)
    db.commit()

    # Claim is unavailable while an admin exists
    assert client.get("/api/v1/auth/claim-admin-status").json() == {"available": False}

    # Wrong confirmation or wrong password rejected
    bad_confirm = client.post(
        "/api/v1/maintenance/transfer-ownership",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"password": "Password123!", "confirmation": "NO"},
    )
    assert bad_confirm.status_code == 400

    bad_pw = client.post(
        "/api/v1/maintenance/transfer-ownership",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"password": "WrongPassword", "confirmation": "TRANSFER"},
    )
    assert bad_pw.status_code == 403

    # Valid transfer removes all admins and agents, keeps leads & activities
    transfer_resp = client.post(
        "/api/v1/maintenance/transfer-ownership",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"password": "Password123!", "confirmation": "TRANSFER"},
    )
    assert transfer_resp.status_code == 200
    body = transfer_resp.json()
    assert body["admins_deleted"] == 1
    assert body["agents_deleted"] == 2
    assert body["leads_preserved"] == 1
    assert body["meta_integration_preserved"] is True

    assert db.query(User).count() == 0
    preserved_lead = db.query(Lead).filter(Lead.id == lead.id).first()
    assert preserved_lead is not None
    assert preserved_lead.assigned_agent_id is None
    assert preserved_lead.created_by is None
    assert db.query(LeadActivity).filter(LeadActivity.lead_id == lead.id).count() == 1

    # Claim is now available
    assert client.get("/api/v1/auth/claim-admin-status").json() == {"available": True}

    # First person to claim becomes admin and receives tokens immediately
    claim_resp = client.post(
        "/api/v1/auth/claim-admin",
        json={
            "full_name": "Client Owner",
            "email": "client.owner@example.com",
            "password": "ClientPassword123!",
            "confirm_password": "ClientPassword123!",
        },
    )
    assert claim_resp.status_code == 201
    claim_data = claim_resp.json()
    assert claim_data["role"] == "admin"
    assert "access_token" in claim_data

    # Second person cannot claim admin anymore
    assert client.get("/api/v1/auth/claim-admin-status").json() == {"available": False}
    second_claim = client.post(
        "/api/v1/auth/claim-admin",
        json={
            "full_name": "Second Person",
            "email": "second@example.com",
            "password": "SecondPassword123!",
            "confirm_password": "SecondPassword123!",
        },
    )
    assert second_claim.status_code == 409

    # New admin can view the preserved lead
    leads_resp = client.get(
        "/api/v1/leads",
        headers={"Authorization": f"Bearer {claim_data['access_token']}"},
    )
    assert leads_resp.status_code == 200
    assert any(item["id"] == lead.id for item in leads_resp.json()["items"])


