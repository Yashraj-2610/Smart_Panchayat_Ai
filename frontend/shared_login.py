"""
Refined Shared Login & Citizen Registration Component for Smart Panchayat AI.
Provides Sign In for both portals and Family Head-only Sign Up for the Citizen Portal.
"""
from typing import Optional, Tuple
import streamlit as st
from utils import API_BASE_URL, post_api, is_authenticated, logout_user


def validate_resident_signup_inputs(
    full_name: str,
    username: str,
    email: str,
    password: str,
    confirm_password: Optional[str] = None,
) -> Tuple[bool, str]:
    """Validate public Family Head signup fields before calling the registration API."""
    clean_name = (full_name or "").strip()
    clean_uname = (username or "").strip()
    clean_email = (email or "").strip()
    raw_pwd = password or ""

    if not clean_name or not clean_uname or not clean_email or not raw_pwd:
        return False, "Please fill in Full Name, Username, Email, and Password."
    if len(clean_name) < 2:
        return False, "Full Name must be at least 2 characters."
    if len(clean_uname) < 3 or " " in clean_uname:
        return False, "Username must be at least 3 characters with no spaces."
    if "@" not in clean_email or "." not in clean_email.split("@")[-1]:
        return False, "Please enter a valid email address."
    if len(raw_pwd) < 6:
        return False, "Password must be at least 6 characters long."
    if confirm_password is not None and raw_pwd != confirm_password:
        return False, "Passwords do not match."
    return True, ""


def register_resident_account(
    full_name: str,
    username: str,
    email: str,
    password: str,
    confirm_password: Optional[str] = None,
    phone_number: Optional[str] = None,
    preferred_language: str = "mr",
) -> bool:
    """Validate and register a public Family Head account via POST /api/v1/auth/register."""
    is_valid, err_msg = validate_resident_signup_inputs(
        full_name=full_name,
        username=username,
        email=email,
        password=password,
        confirm_password=confirm_password,
    )
    if not is_valid:
        st.error(f"⚠️ {err_msg}")
        return False

    # Public registration is strictly restricted to Family Head accounts
    payload = {
        "full_name": full_name.strip(),
        "username": username.strip().lower(),
        "email": email.strip().lower(),
        "password": password,
        "role": "Family Head",
        "preferred_language": preferred_language or "mr",
    }
    if phone_number and phone_number.strip():
        payload["phone_number"] = phone_number.strip()

    with st.spinner("Creating resident account..."):
        res = post_api(API_BASE_URL, "auth/register", payload)
        if res and "access_token" in res:
            user_obj = res.get("user", {})
            st.session_state["auth_token"] = res["access_token"]
            st.session_state["current_user"] = user_obj
            st.session_state["user_role"] = user_obj.get("role", "Family Head")
            st.success(
                f"✓ Account created for {user_obj.get('full_name', full_name.strip())}! "
                "You are now signed in and can use these credentials anytime."
            )
            st.rerun()
            return True
    return False


def show_login_interface(allow_signup: bool = False, preferred_language: str = "mr"):
    """Unified login interface used by Family Portal (with Family Head Sign Up) and Sarpanch Dashboard."""
    user_key = "current_user"

    if not is_authenticated():
        header_subtitle = (
            "Sign in or create a Family Head account"
            if allow_signup
            else "Alandi Gram Panchayat Decision Support System"
        )
        st.markdown(f"""
        <div style="background: linear-gradient(135deg, #1E40AF, #2563EB); padding: 14px 16px; border-radius: 12px; color: white; margin-bottom: 12px; box-shadow: 0 4px 12px rgba(37,99,235,0.2);">
            <div style="font-size: 16px; font-weight: 700; display:flex; align-items:center; gap:8px;">
                🔐 Resident & Panchayat Access
            </div>
            <div style="font-size: 11px; opacity: 0.9; margin-top: 4px;">
                {header_subtitle}
            </div>
        </div>
        """, unsafe_allow_html=True)

        if allow_signup:
            tab_signin, tab_signup = st.tabs(["🔑 Sign In", "📝 Sign Up"])
            with tab_signin:
                _render_login_form()
            with tab_signup:
                _render_resident_signup_form(preferred_language=preferred_language)
        else:
            st.markdown("**🔑 Sign In**")
            _render_login_form()

        st.caption("🔒 End-to-End Encrypted • Role-Based Access")

    else:
        user = st.session_state.get(user_key, {})
        role = user.get("role") if isinstance(user, dict) else st.session_state.get("user_role", "Resident")
        name = user.get("full_name") if isinstance(user, dict) else str(user)
        uname = user.get("username", "") if isinstance(user, dict) else ""

        # Role badge color
        role_color = "#10B981" if role == "Sarpanch" else ("#3B82F6" if "Admin" in role else "#F59E0B")

        st.markdown(f"""
        <div style="background: white; border: 1px solid #E5E7EB; border-left: 4px solid {role_color}; padding: 12px 14px; border-radius: 10px; margin-bottom: 12px; box-shadow: 0 2px 6px rgba(0,0,0,0.04);">
            <div style="font-size: 11px; text-transform: uppercase; color: {role_color}; font-weight: 700; letter-spacing: 0.5px;">
                ● Signed In ({role})
            </div>
            <div style="font-size: 14px; font-weight: 700; color: #111827; margin-top: 2px;">
                {name}
            </div>
            <div style="font-size: 11px; color: #6B7280;">
                @{uname} • Alandi Panchayat
            </div>
        </div>
        """, unsafe_allow_html=True)

        if st.button("🚪 Sign Out", type="secondary", use_container_width=True, key="unified_signout_btn"):
            logout_user()


def _render_login_form():
    """Render sidebar Sign In form."""
    with st.form("sidebar_custom_login", clear_on_submit=False):
        identifier = st.text_input("Username or Email", placeholder="Enter your username or email", key="unified_login_id")
        password = st.text_input("Password", type="password", placeholder="••••••••", key="unified_login_pw")
        submitted = st.form_submit_button("Sign In", type="primary", use_container_width=True)

        if submitted:
            if identifier and password:
                _perform_login(identifier, password)
            else:
                st.error("Please enter both username and password.")


def _render_resident_signup_form(preferred_language: str = "mr"):
    """Render sidebar Family Head registration form."""
    st.markdown("**📝 Create Resident Account**")
    st.caption("Register as a **Family Head** to manage your household and report issues.")
    with st.form("sidebar_resident_signup", clear_on_submit=False):
        full_name = st.text_input("Full Name", placeholder="e.g. Ramesh Patil", key="sidebar_reg_name")
        username = st.text_input("Username", placeholder="e.g. ramesh_p (min 3 chars)", key="sidebar_reg_uname")
        email = st.text_input("Email", placeholder="e.g. ramesh@example.com", key="sidebar_reg_email")
        password = st.text_input("Password (min 6 chars)", type="password", placeholder="••••••••", key="sidebar_reg_pw")
        confirm_password = st.text_input("Confirm Password", type="password", placeholder="••••••••", key="sidebar_reg_pw2")
        submitted = st.form_submit_button("Create Resident Account", type="primary", use_container_width=True)

        if submitted:
            register_resident_account(
                full_name=full_name,
                username=username,
                email=email,
                password=password,
                confirm_password=confirm_password,
                preferred_language=preferred_language,
            )


def _perform_login(identifier: str, password: str):
    """Internal helper to execute login via backend API"""
    with st.spinner("Authenticating..."):
        res = post_api(API_BASE_URL, "auth/login", {"username_or_email": identifier, "password": password})
        if res and "access_token" in res:
            st.session_state["auth_token"] = res["access_token"]
            st.session_state["current_user"] = res.get("user", res)
            st.session_state["user_role"] = res.get("user", {}).get("role", "User")
            st.success(f"✓ Welcome, {res.get('user', {}).get('full_name', identifier)}!")
            st.rerun()
        else:
            st.error("❌ Authentication failed. Please check credentials.")
