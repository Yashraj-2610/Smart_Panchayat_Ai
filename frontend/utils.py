"""
Enhanced utility functions for Streamlit frontends
Includes authentication, RBAC, retry logic, caching, and privacy helpers
"""
import os
import streamlit as st
import requests
import time
from functools import wraps
from typing import Optional, Dict, Any

def get_api_base_url() -> str:
    """Resolve API base URL from Streamlit secrets or environment variable."""
    url = None
    try:
        if "API_BASE_URL" in st.secrets:
            url = st.secrets["API_BASE_URL"]
    except Exception:
        pass

    if not url:
        url = os.getenv("API_BASE_URL", "http://localhost:8000/api/v1")

    url = str(url).strip().strip('"').strip("'").rstrip("/")
    if not url.startswith(("http://", "https://")):
        scheme = "http://" if url.startswith(("localhost", "127.0.0.1")) else "https://"
        url = f"{scheme}{url}"
    if not url.endswith("/api/v1"):
        url = f"{url}/api/v1"
    return url


# Base URL for API
API_BASE_URL = get_api_base_url()


def display_success(msg: str):
    """Display styled success message"""
    return st.success(msg)


def display_warning(msg: str):
    """Display styled warning message"""
    return st.warning(msg)


def display_info(msg: str):
    """Display styled info message"""
    return st.info(msg)


def get_auth_headers() -> Dict[str, str]:
    """Get Authorization headers from Streamlit session state"""
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json"
    }
    token = st.session_state.get("auth_token")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def is_authenticated() -> bool:
    """Check if a user is currently logged in"""
    return bool(st.session_state.get("auth_token") and st.session_state.get("current_user"))


def get_current_user_role() -> Optional[str]:
    """Get the role of the logged in user"""
    user = st.session_state.get("current_user")
    if user:
        return user.get("role")
    return None


def logout_user():
    """Clear user session state on logout"""
    for key in ("auth_token", "current_user", "user_role", "household_id", "household_code", "agent_analysis"):
        st.session_state.pop(key, None)
    st.success("Logged out successfully!")
    st.rerun()


def retry_with_backoff(max_retries=3, backoff_factor=2):
    """Decorator to retry API calls with exponential backoff"""
    def decorator(func):
        @wraps(func)
        def wrapper(*args, **kwargs):
            for attempt in range(max_retries):
                try:
                    return func(*args, **kwargs)
                except requests.exceptions.ConnectionError:
                    if attempt == max_retries - 1:
                        raise
                    time.sleep(backoff_factor ** attempt)
                except requests.exceptions.Timeout:
                    if attempt == max_retries - 1:
                        raise
                    time.sleep(backoff_factor ** attempt)
        return wrapper
    return decorator


def _request_with_retry(method: str, url: str, timeout: int, max_retries: int = 4, **kwargs) -> requests.Response:
    """Execute HTTP request with bounded backoff for Render cold starts (~60s).

    Retries only transient network errors, timeouts, and 502/503/504 responses.
    Non-recoverable client/auth errors (400, 401, 403, 404, 422) fail immediately.
    """
    backoff_schedule = (2, 4, 8)
    last_exc = None
    for attempt in range(max_retries):
        try:
            response = requests.request(method, url, timeout=timeout, **kwargs)
            if response.status_code in (502, 503, 504) and attempt < max_retries - 1:
                delay = backoff_schedule[min(attempt, len(backoff_schedule) - 1)]
                time.sleep(delay)
                continue
            response.raise_for_status()
            return response
        except (requests.exceptions.ConnectionError, requests.exceptions.Timeout) as exc:
            last_exc = exc
            if attempt < max_retries - 1:
                delay = backoff_schedule[min(attempt, len(backoff_schedule) - 1)]
                time.sleep(delay)
                continue
            raise
    if last_exc:
        raise last_exc


@st.cache_data(ttl=180)  # Cache for 3 minutes
def fetch_api_cached(base_url: str, endpoint: str) -> Optional[Dict[Any, Any]]:
    """Fetch data from API with caching"""
    return fetch_api(base_url, endpoint)


def fetch_api(base_url: str, endpoint: str, timeout: int = 20) -> Optional[Dict[Any, Any]]:
    """
    Fetch data from API with authentication token and bounded cold-start retries
    """
    try:
        response = _request_with_retry(
            "GET",
            f"{base_url}/{endpoint}",
            timeout=timeout,
            max_retries=4,
            headers=get_auth_headers(),
        )
        return response.json()

    except requests.exceptions.ConnectionError:
        st.error("⚠️ Cannot connect to server. Please check if the backend is running.")
        st.info("💡 Render free tier service may take up to ~60s to wake up from sleep. Please wait a moment and retry.")
        return None

    except requests.exceptions.Timeout:
        st.error("⏱️ Request timed out. The server is taking longer than expected to respond.")
        st.info("💡 Render free tier service may still be waking up (~60s cold start). Please retry in a few seconds.")
        return None

    except requests.exceptions.HTTPError as e:
        if e.response.status_code == 401:
            st.warning("🔒 Session expired or unauthorized. Please log in.")
        elif e.response.status_code == 403:
            st.error("🚫 Access Denied: Your account role does not have permission for this resource.")
        elif e.response.status_code == 404:
            st.error(f"❌ Resource not found: {endpoint}")
        elif e.response.status_code == 500:
            st.error("🔥 Server error. Please try again later.")
        else:
            st.error(f"❌ HTTP Error {e.response.status_code}")
        return None

    except Exception as e:
        st.error(f"❌ Request failed: {str(e)}")
        return None


def post_api(base_url: str, endpoint: str, data: Dict, timeout: int = 20) -> Optional[Dict[Any, Any]]:
    """
    POST data to API with authentication token and bounded cold-start retries
    """
    try:
        response = _request_with_retry(
            "POST",
            f"{base_url}/{endpoint}",
            timeout=timeout,
            max_retries=4,
            json=data,
            headers=get_auth_headers(),
        )
        return response.json()

    except requests.exceptions.ConnectionError:
        st.error("⚠️ Cannot connect to server. Please check if the backend is running.")
        st.info("💡 Render free tier service may take up to ~60s to wake up from sleep. Please wait a moment and retry.")
        return None

    except requests.exceptions.Timeout:
        st.error("⏱️ Request timed out. Please retry in a few seconds.")
        st.info("💡 Render free tier service may still be waking up (~60s cold start).")
        return None

    except requests.exceptions.HTTPError as e:
        if e.response.status_code == 401:
            st.error("🔒 Authentication required. Please log in.")
        elif e.response.status_code == 403:
            st.error("🚫 Access Denied: You do not have permission to perform this action.")
        elif e.response.status_code == 422:
            st.error("❌ Validation Error. Please check your inputs.")
            try:
                err_detail = e.response.json()
                if "details" in err_detail or "detail" in err_detail:
                    st.json(err_detail.get("details") or err_detail.get("detail"))
            except:
                pass
        elif e.response.status_code == 400:
            try:
                err = e.response.json().get("detail", "Bad Request")
                st.error(f"❌ {err}")
            except:
                st.error("❌ Bad Request (400)")
        else:
            st.error(f"❌ HTTP Error {e.response.status_code}")
        return None

    except Exception as e:
        st.error(f"❌ Request failed: {str(e)}")
        return None


def render_auth_sidebar(base_url: str):
    """Render Login / Logout / User profile box in Streamlit sidebar"""
    st.sidebar.markdown("---")
    st.sidebar.markdown("### 🔐 Security & Access")

    if is_authenticated():
        user = st.session_state["current_user"]
        role = user.get("role", "User")
        name = user.get("full_name", user.get("username", "User"))

        st.sidebar.success(f"👤 **{name}**")
        st.sidebar.caption(f"Role: `{role}` | 🛡️ E2E PII Protected")

        if st.sidebar.button("🚪 Log Out", key="sidebar_logout_btn", use_container_width=True):
            logout_user()
    else:
        st.sidebar.info("👋 You are in Guest / Public View")
        with st.sidebar.expander("🔑 Quick Login / Sign In", expanded=False):
            with st.form("sidebar_login_form"):
                login_id = st.text_input("Username / Email", placeholder="e.g. sarpanch or resident")
                password = st.text_input("Password", type="password")
                submitted = st.form_submit_button("Sign In", use_container_width=True)

                if submitted and login_id and password:
                    res = post_api(base_url, "auth/login", {
                        "username_or_email": login_id,
                        "password": password
                    })
                    if res and "access_token" in res:
                        st.session_state["auth_token"] = res["access_token"]
                        st.session_state["current_user"] = res["user"]
                        st.success(f"Welcome {res['user']['full_name']}!")
                        st.rerun()
                    else:
                        st.error("Invalid credentials")

            st.caption("Sign in with your assigned Gram Panchayat or Citizen account.")


def render_privacy_badge():
    """Render standard privacy protection notice"""
    st.info("🔒 **Privacy-First Design**: No Aadhaar numbers are collected or stored; contact phone numbers are omitted from API responses and access is protected by RBAC.")
