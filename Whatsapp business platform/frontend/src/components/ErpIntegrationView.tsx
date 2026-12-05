import React, { useState } from 'react';
import {
  Copy,
  Check,
  Terminal,
  Send,
  CheckCircle2,
  AlertCircle,
  Laptop,
  Code2,
  FileText,
  ShieldCheck,
  CheckCheck
} from 'lucide-react';
import axios from 'axios';

interface ErpIntegrationViewProps {
  user: any;
  license?: any;
}

export const ErpIntegrationView: React.FC<ErpIntegrationViewProps> = ({ user, license }) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeMainTab, setActiveMainTab] = useState<'setup' | 'docs' | 'test'>('setup');
  const [selectedEndpoint, setSelectedEndpoint] = useState<'send_multipart' | 'send_template' | 'send_get' | 'test_ping' | 'quota_check'>('send_multipart');
  const [selectedLanguage, setSelectedLanguage] = useState<'curl' | 'js' | 'python' | 'php' | 'csharp'>('curl');

  // Live Test states
  const [testNumber, setTestNumber] = useState('');
  const [testMessage, setTestMessage] = useState('Hello! This is a test message from WhatsApp Business API.');
  const [testFile, setTestFile] = useState<File | null>(null);
  const [testLoading, setTestLoading] = useState(false);
  const [testResponse, setTestResponse] = useState<{ success: boolean; msg: string } | null>(null);

  const port = typeof window !== 'undefined' && window.location.port ? window.location.port : '7050';
  const apiBaseEnv = import.meta.env.VITE_API_BASE_URL;
  const baseUrl =
    apiBaseEnv && (apiBaseEnv.startsWith('http://') || apiBaseEnv.startsWith('https://'))
      ? apiBaseEnv.replace(/\/api\/?$/, '')
      : typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : `http://localhost:${port}`;
  const businessEndpoint = `${baseUrl}/business`;

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleLiveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testNumber) {
      setTestResponse({ success: false, msg: 'Recipient mobile number is required' });
      return;
    }

    setTestLoading(true);
    setTestResponse(null);

    try {
      const formData = new FormData();
      formData.append('receiverMobileNo', testNumber);
      formData.append('message', testMessage);
      formData.append('username', user?.email || 'admin@gmail.com');
      if (testFile) {
        formData.append('UploadFile', testFile);
      }

      const res = await axios.post(businessEndpoint, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      const responseText = typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
      setTestResponse({ success: true, msg: responseText });
    } catch (err: any) {
      const errMsg = err.response?.data?.error || err.response?.data || err.message;
      setTestResponse({ success: false, msg: typeof errMsg === 'string' ? errMsg : JSON.stringify(errMsg) });
    } finally {
      setTestLoading(false);
    }
  };

  // ─── Code Snippets Generator ───────────────────────────────────────
  const getCodeSnippet = () => {
    const userEmail = user?.email || 'admin@gmail.com';

    switch (selectedEndpoint) {
      case 'send_multipart':
        if (selectedLanguage === 'curl') {
          return `curl --location '${businessEndpoint}' \\
  --form 'receiverMobileNo="919876543210"' \\
  --form 'message="Dear Customer, your invoice is attached."' \\
  --form 'UploadFile=@"C:/Invoices/Invoice_101.pdf"' \\
  --form 'username="${userEmail}"' \\
  --form 'password="your_password"'`;
        }
        if (selectedLanguage === 'js') {
          return `// Node.js (Fetch API with FormData)
import fs from 'fs';

const formData = new FormData();
formData.append('receiverMobileNo', '919876543210');
formData.append('message', 'Dear Customer, your invoice is attached.');
formData.append('UploadFile', fs.createReadStream('C:/Invoices/Invoice_101.pdf'));
formData.append('username', '${userEmail}');
formData.append('password', 'your_password');

const response = await fetch('${businessEndpoint}', {
  method: 'POST',
  body: formData
});
const result = await response.text();
console.log(result);`;
        }
        if (selectedLanguage === 'python') {
          return `# Python 3 (requests)
import requests

url = "${businessEndpoint}"
payload = {
    'receiverMobileNo': '919876543210',
    'message': 'Dear Customer, your invoice is attached.',
    'username': '${userEmail}',
    'password': 'your_password'
}
files = [
    ('UploadFile', ('Invoice_101.pdf', open('C:/Invoices/Invoice_101.pdf', 'rb'), 'application/pdf'))
]

response = requests.post(url, data=payload, files=files)
print(response.text)`;
        }
        if (selectedLanguage === 'php') {
          return `<?php
$curl = curl_init();
curl_setopt_array($curl, array(
  CURLOPT_URL => '${businessEndpoint}',
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_CUSTOMREQUEST => 'POST',
  CURLOPT_POSTFIELDS => array(
    'receiverMobileNo' => '919876543210',
    'message' => 'Dear Customer, your invoice is attached.',
    'UploadFile' => new CURLFILE('C:/Invoices/Invoice_101.pdf'),
    'username' => '${userEmail}',
    'password' => 'your_password'
  ),
));
$response = curl_exec($curl);
curl_close($curl);
echo $response;
?>`;
        }
        if (selectedLanguage === 'csharp') {
          return `// C# (.NET RestSharp - Desktop ERPs)
using RestSharp;

var client = new RestClient("${businessEndpoint}");
var request = new RestRequest("", Method.Post);
request.AlwaysMultipartFormData = true;

request.AddParameter("receiverMobileNo", "919876543210");
request.AddParameter("message", "Dear Customer, your invoice is attached.");
request.AddParameter("username", "${userEmail}");
request.AddParameter("password", "your_password");
request.AddFile("UploadFile", @"C:\\Invoices\\Invoice_101.pdf");

RestResponse response = await client.ExecuteAsync(request);
Console.WriteLine(response.Content);`;
        }
        break;

      case 'send_get':
        if (selectedLanguage === 'curl') {
          return `curl -G '${businessEndpoint}' \\
  --data-urlencode 'receiverMobileNo=919876543210' \\
  --data-urlencode 'message=Hello from ERP!' \\
  --data-urlencode 'username=${userEmail}'`;
        }
        if (selectedLanguage === 'js') {
          return `const url = '${businessEndpoint}?' + new URLSearchParams({
  receiverMobileNo: '919876543210',
  message: 'Hello from ERP!',
  username: '${userEmail}'
});

const res = await fetch(url);
console.log(await res.text());`;
        }
        if (selectedLanguage === 'python') {
          return `import requests

res = requests.get('${businessEndpoint}', params={
    'receiverMobileNo': '919876543210',
    'message': 'Hello from ERP!',
    'username': '${userEmail}'
})
print(res.text)`;
        }
        if (selectedLanguage === 'php') {
          return `<?php
$url = '${businessEndpoint}?' . http_build_query([
  'receiverMobileNo' => '919876543210',
  'message' => 'Hello from ERP!',
  'username' => '${userEmail}'
]);
$response = file_get_contents($url);
echo $response;
?>`;
        }
        if (selectedLanguage === 'csharp') {
          return `var client = new HttpClient();
var url = "${businessEndpoint}?receiverMobileNo=919876543210&message=Hello";
var response = await client.GetStringAsync(url);
Console.WriteLine(response);`;
        }
        break;

      case 'test_ping':
        if (selectedLanguage === 'curl') {
          return `curl -X GET '${businessEndpoint}'`;
        }
        if (selectedLanguage === 'js') {
          return `const res = await fetch('${businessEndpoint}');
console.log(await res.text()); // SUCCESS: Connection Verified`;
        }
        if (selectedLanguage === 'python') {
          return `import requests
res = requests.get('${businessEndpoint}')
print(res.text)`;
        }
        if (selectedLanguage === 'php') {
          return `<?php echo file_get_contents('${businessEndpoint}'); ?>`;
        }
        if (selectedLanguage === 'csharp') {
          return `var client = new HttpClient();
var response = await client.GetStringAsync("${businessEndpoint}");
Console.WriteLine(response);`;
        }
        break;

      case 'send_template':
        if (selectedLanguage === 'curl') {
          return `curl --location '${businessEndpoint}' \\
  --form 'receiverMobileNo="919876543210"' \\
  --form 'templateName="orderdetails"' \\
  --form 'language="en_US"' \\
  --form 'param1="Rahul Sharma"' \\
  --form 'param2="INV-1024"' \\
  --form 'UploadFile=@"C:/Invoices/Invoice_101.pdf"' \\
  --form 'username="${userEmail}"'`;
        }
        if (selectedLanguage === 'js') {
          return `// Node.js (Send Approved Meta Template)
const params = new URLSearchParams({
  receiverMobileNo: '919876543210',
  templateName: 'orderdetails', // Optional if Default Template is set
  language: 'en_US',
  param1: 'Rahul Sharma',
  param2: 'INV-1024',
  username: '${userEmail}'
});

const res = await fetch(\`${businessEndpoint}?\${params.toString()}\`);
console.log(await res.text());`;
        }
        if (selectedLanguage === 'python') {
          return `import requests

params = {
    'receiverMobileNo': '919876543210',
    'templateName': 'orderdetails', # Optional if Default Template is set
    'language': 'en_US',
    'param1': 'Rahul Sharma',
    'param2': 'INV-1024',
    'username': '${userEmail}'
}
res = requests.get('${businessEndpoint}', params=params)
print(res.text)`;
        }
        if (selectedLanguage === 'php') {
          return `<?php
$query = http_build_query([
  'receiverMobileNo' => '919876543210',
  'templateName' => 'orderdetails',
  'language' => 'en_US',
  'param1' => 'Rahul Sharma',
  'param2' => 'INV-1024',
  'username' => '${userEmail}'
]);
echo file_get_contents('${businessEndpoint}?' . $query);
?>`;
        }
        if (selectedLanguage === 'csharp') {
          return `var client = new HttpClient();
var url = "${businessEndpoint}?receiverMobileNo=919876543210&templateName=orderdetails&language=en_US&param1=Rahul+Sharma&param2=INV-1024&username=${userEmail}";
var response = await client.GetStringAsync(url);
Console.WriteLine(response);`;
        }
        break;

      case 'quota_check':
        if (selectedLanguage === 'curl') {
          return `curl -X GET '${baseUrl}/api/activation/status'`;
        }
        if (selectedLanguage === 'js') {
          return `const res = await fetch('${baseUrl}/api/activation/status');
const data = await res.json();
console.log('Remaining Quota:', data.sms_quota_remaining);`;
        }
        if (selectedLanguage === 'python') {
          return `import requests
data = requests.get('${baseUrl}/api/activation/status').json()
print("Quota Remaining:", data.get('sms_quota_remaining'))`;
        }
        if (selectedLanguage === 'php') {
          return `<?php
$json = file_get_contents('${baseUrl}/api/activation/status');
$data = json_decode($json, true);
echo "Remaining Quota: " . $data['sms_quota_remaining'];
?>`;
        }
        if (selectedLanguage === 'csharp') {
          return `var client = new HttpClient();
var json = await client.GetStringAsync("${baseUrl}/api/activation/status");
Console.WriteLine(json);`;
        }
        break;
    }
    return '';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* ─── Sleek Top Header Bar ──────────────────────────────────── */}
      <div className="card" style={{ padding: '14px 18px', borderRadius: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              background: 'rgba(37, 99, 235, 0.08)',
              color: '#2563eb',
              width: 36,
              height: 36,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              <Laptop size={20} />
            </div>
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
                LogicReminder & ERP Integration
              </div>
              <div style={{ color: '#64748b', fontSize: '0.8rem', marginTop: 1 }}>
                Send automated WhatsApp messages & PDF invoices directly from your billing software.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {/* Live Indicator */}
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              color: '#059669',
              padding: '5px 10px',
              borderRadius: 6,
              fontSize: '0.78rem',
              fontWeight: 600
            }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981' }}></span>
              <span>Port {port} Live</span>
            </div>

            {/* Sub Tabs */}
            <div style={{ display: 'flex', background: '#f1f5f9', padding: 3, borderRadius: 8, gap: 2 }}>
              <button
                type="button"
                onClick={() => setActiveMainTab('setup')}
                style={{
                  padding: '5px 12px',
                  borderRadius: 6,
                  border: 'none',
                  fontSize: '0.8rem',
                  fontWeight: activeMainTab === 'setup' ? 700 : 500,
                  cursor: 'pointer',
                  background: activeMainTab === 'setup' ? '#ffffff' : 'transparent',
                  color: activeMainTab === 'setup' ? '#2563eb' : '#475569',
                  boxShadow: activeMainTab === 'setup' ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                Software Setup
              </button>

              <button
                type="button"
                onClick={() => setActiveMainTab('docs')}
                style={{
                  padding: '5px 12px',
                  borderRadius: 6,
                  border: 'none',
                  fontSize: '0.8rem',
                  fontWeight: activeMainTab === 'docs' ? 700 : 500,
                  cursor: 'pointer',
                  background: activeMainTab === 'docs' ? '#ffffff' : 'transparent',
                  color: activeMainTab === 'docs' ? '#2563eb' : '#475569',
                  boxShadow: activeMainTab === 'docs' ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                API Docs
              </button>

              <button
                type="button"
                onClick={() => setActiveMainTab('test')}
                style={{
                  padding: '5px 12px',
                  borderRadius: 6,
                  border: 'none',
                  fontSize: '0.8rem',
                  fontWeight: activeMainTab === 'test' ? 700 : 500,
                  cursor: 'pointer',
                  background: activeMainTab === 'test' ? '#ffffff' : 'transparent',
                  color: activeMainTab === 'test' ? '#10b981' : '#475569',
                  boxShadow: activeMainTab === 'test' ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                Test Message
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ─── TAB 1: SOFTWARE SETUP (CLEAN & NON-TECH) ─────────────── */}
      {activeMainTab === 'setup' && (
        <div
          className="erp-setup-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 14
          }}
        >
          {/* Card 1: 4 Connection Values */}
          <div className="card" style={{ padding: 18, borderRadius: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
              <ShieldCheck size={16} style={{ color: '#2563eb' }} />
              <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f172a' }}>
                Software Configuration Values
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Channel */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '8px 12px',
                background: '#f8fafc',
                borderRadius: 6,
                border: '1px solid #e2e8f0'
              }}>
                <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>Channel / Type</span>
                <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#059669' }}>● WhatsApp</span>
              </div>

              {/* API URL */}
              <div style={{
                padding: '8px 12px',
                background: '#f8fafc',
                borderRadius: 6,
                border: '1px solid #e2e8f0'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>API URL / Host</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(businessEndpoint, 'url_clean')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      color: copiedKey === 'url_clean' ? '#10b981' : '#2563eb',
                      cursor: 'pointer',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: 4,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4
                    }}
                  >
                    {copiedKey === 'url_clean' ? <Check size={11} /> : <Copy size={11} />}
                    <span>{copiedKey === 'url_clean' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <div style={{ fontFamily: 'monospace', fontSize: '0.88rem', fontWeight: 700, color: '#0f172a', wordBreak: 'break-all' }}>
                  {businessEndpoint}
                </div>
              </div>

              {/* Username */}
              <div style={{
                padding: '8px 12px',
                background: '#f8fafc',
                borderRadius: 6,
                border: '1px solid #e2e8f0'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>Username</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(user?.email || 'admin@gmail.com', 'user_clean')}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      color: copiedKey === 'user_clean' ? '#10b981' : '#2563eb',
                      cursor: 'pointer',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: 4,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4
                    }}
                  >
                    {copiedKey === 'user_clean' ? <Check size={11} /> : <Copy size={11} />}
                    <span>{copiedKey === 'user_clean' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#0f172a' }}>
                  {user?.email || 'admin@gmail.com'}
                </div>
              </div>

              {/* Password */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '8px 12px',
                background: '#f8fafc',
                borderRadius: 6,
                border: '1px solid #e2e8f0'
              }}>
                <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>Password</span>
                <span style={{ fontSize: '0.84rem', fontWeight: 600, color: '#0f172a' }}>Your account password</span>
              </div>
            </div>
          </div>

          {/* Card 2: 3-Step Setup Guide */}
          <div className="card" style={{ padding: 18, borderRadius: 10, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '0.92rem', fontWeight: 700, margin: '0 0 10px 0', color: '#0f172a' }}>
                3-Step Connection Guide
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: '#2563eb',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    flexShrink: 0,
                    marginTop: 1
                  }}>1</div>
                  <div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>Open Settings in Your Software</div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}>In LogicReminder or Busy, open <b>Add WhatsApp Configuration</b>.</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: '#2563eb',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    flexShrink: 0,
                    marginTop: 1
                  }}>2</div>
                  <div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>Paste the API URL & Username</div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Paste the values from the left card into your software.</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: '#10b981',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    flexShrink: 0,
                    marginTop: 1
                  }}>3</div>
                  <div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>Click "TEST CONNECTION" & Save</div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Click TEST CONNECTION to confirm green status, then save. Done!</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Verification Note */}
            {/* <div style={{
              marginTop: 12,
              padding: '8px 12px',
              borderRadius: 6,
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: '0.78rem',
              color: '#166534',
              fontWeight: 500
            }}>
              <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
              <span>Tested & compatible with <b>LogicReminder, Busy, Tally, Marg ERP</b>.</span>
            </div> */}
          </div>
        </div>
      )}

      {/* ─── TEMPLATE SENDING GUIDE (NON-DEVELOPER FRIENDLY) ──────── */}
      {activeMainTab === 'setup' && (
        <div className="card" style={{ padding: 18, borderRadius: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#0f172a' }}>
                How to Send WhatsApp Template Messages (No Developer Needed)
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                Follow these simple steps to send approved Meta templates from your billing software or browser.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveMainTab('docs');
                setSelectedEndpoint('send_template');
              }}
              style={{
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: 6,
                padding: '6px 12px',
                fontSize: '0.76rem',
                fontWeight: 600,
                color: '#1d4ed8',
                cursor: 'pointer'
              }}
            >
              View Full Template Docs →
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 14 }}>
            <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                1. Default Template (Automatic)
              </div>
              <div style={{ fontSize: '0.76rem', color: '#475569', lineHeight: 1.5 }}>
                If a <b>Default Template</b> is configured in system settings, you do not need to pass a template name. Every message sent to <code>/business</code> automatically uses your default approved template.
              </div>
            </div>

            <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                2. Choose a Specific Template
              </div>
              <div style={{ fontSize: '0.76rem', color: '#475569', lineHeight: 1.5 }}>
                To use a specific template from <b>Meta Templates Manager</b>, simply add <code>templateName=your_template_name</code> (for example: <code>orderdetails</code>) and optional <code>language=en_US</code>.
              </div>
            </div>

            <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                3. Fill Variables ({"{{1}}, {{2}}"})
              </div>
              <div style={{ fontSize: '0.76rem', color: '#475569', lineHeight: 1.5 }}>
                Pass values using <code>param1</code>, <code>param2</code>... <b>OR</b> simply separate values with a comma in <code>message</code> (example: <code>Rahul,INV-101,1500</code>). Attach PDF bills in <code>UploadFile</code>.
              </div>
            </div>
          </div>

          <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 8, padding: '10px 12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#334155' }}>
                Ready-to-Use Browser / ERP URL Example (Just replace phone number &amp; template name):
              </span>
              <button
                type="button"
                onClick={() => copyToClipboard(
                  `${businessEndpoint}?receiverMobileNo=919876543210&templateName=orderdetails&message=Rahul,INV-1024,1500&username=${user?.email || 'admin@gmail.com'}`,
                  'tpl_url_example'
                )}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 4,
                  padding: '3px 8px',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  color: '#0f172a',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4
                }}
              >
                {copiedKey === 'tpl_url_example' ? <Check size={11} color="#10b981" /> : <Copy size={11} />}
                <span>{copiedKey === 'tpl_url_example' ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>
            <div style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: '#1e293b', wordBreak: 'break-all' }}>
              {`${businessEndpoint}?receiverMobileNo=919876543210&templateName=orderdetails&message=Rahul,INV-1024,1500&username=${user?.email || 'admin@gmail.com'}`}
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 2: POSTMAN-STYLE API DOCUMENTATION ───────────────── */}
      {activeMainTab === 'docs' && (
        <div
          className="erp-docs-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(220px, 260px) minmax(0, 1fr)',
            gap: 14,
            alignItems: 'start'
          }}
        >
          {/* Endpoints Sidebar */}
          <div className="card" style={{ padding: 12, borderRadius: 10 }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8, paddingLeft: 4 }}>
              API Endpoints
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {/* Endpoint 1 */}
              <button
                type="button"
                onClick={() => setSelectedEndpoint('send_multipart')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: '1px solid',
                  borderColor: selectedEndpoint === 'send_multipart' ? '#bfdbfe' : 'transparent',
                  background: selectedEndpoint === 'send_multipart' ? '#eff6ff' : 'transparent',
                  textAlign: 'left',
                  cursor: 'pointer'
                }}
              >
                <span style={{
                  fontSize: '0.65rem',
                  fontWeight: 800,
                  background: '#dcfce7',
                  color: '#15803d',
                  padding: '2px 5px',
                  borderRadius: 4
                }}>POST</span>
                <div style={{ overflow: 'hidden' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>
                    /business
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Send Message & PDF Bill</div>
                </div>
              </button>

              {/* Endpoint 2: Template */}
              <button
                type="button"
                onClick={() => setSelectedEndpoint('send_template')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: '1px solid',
                  borderColor: selectedEndpoint === 'send_template' ? '#bfdbfe' : 'transparent',
                  background: selectedEndpoint === 'send_template' ? '#eff6ff' : 'transparent',
                  textAlign: 'left',
                  cursor: 'pointer'
                }}
              >
                <span style={{
                  fontSize: '0.65rem',
                  fontWeight: 800,
                  background: '#fef3c7',
                  color: '#b45309',
                  padding: '2px 5px',
                  borderRadius: 4
                }}>ALL</span>
                <div style={{ overflow: 'hidden' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>
                    /business (Template)
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Send Approved Template</div>
                </div>
              </button>

              {/* Endpoint 3 */}
              <button
                type="button"
                onClick={() => setSelectedEndpoint('send_get')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: '1px solid',
                  borderColor: selectedEndpoint === 'send_get' ? '#bfdbfe' : 'transparent',
                  background: selectedEndpoint === 'send_get' ? '#eff6ff' : 'transparent',
                  textAlign: 'left',
                  cursor: 'pointer'
                }}
              >
                <span style={{
                  fontSize: '0.65rem',
                  fontWeight: 800,
                  background: '#e0e7ff',
                  color: '#4338ca',
                  padding: '2px 5px',
                  borderRadius: 4
                }}>GET</span>
                <div style={{ overflow: 'hidden' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>
                    /business (Query)
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>URL Template Method</div>
                </div>
              </button>

              {/* Endpoint 3 */}
              <button
                type="button"
                onClick={() => setSelectedEndpoint('test_ping')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: '1px solid',
                  borderColor: selectedEndpoint === 'test_ping' ? '#bfdbfe' : 'transparent',
                  background: selectedEndpoint === 'test_ping' ? '#eff6ff' : 'transparent',
                  textAlign: 'left',
                  cursor: 'pointer'
                }}
              >
                <span style={{
                  fontSize: '0.65rem',
                  fontWeight: 800,
                  background: '#e0e7ff',
                  color: '#4338ca',
                  padding: '2px 5px',
                  borderRadius: 4
                }}>GET</span>
                <div style={{ overflow: 'hidden' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>
                    /business (Ping)
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Connection Status Ping</div>
                </div>
              </button>

              {/* Endpoint 4 */}
              <button
                type="button"
                onClick={() => setSelectedEndpoint('quota_check')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: '1px solid',
                  borderColor: selectedEndpoint === 'quota_check' ? '#bfdbfe' : 'transparent',
                  background: selectedEndpoint === 'quota_check' ? '#eff6ff' : 'transparent',
                  textAlign: 'left',
                  cursor: 'pointer'
                }}
              >
                <span style={{
                  fontSize: '0.65rem',
                  fontWeight: 800,
                  background: '#e0e7ff',
                  color: '#4338ca',
                  padding: '2px 5px',
                  borderRadius: 4
                }}>GET</span>
                <div style={{ overflow: 'hidden' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>
                    /api/activation/status
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Check Remaining Balance</div>
                </div>
              </button>
            </div>
          </div>

          {/* Endpoint Details */}
          <div className="card" style={{ padding: 18, borderRadius: 10 }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  background: selectedEndpoint === 'send_multipart' ? '#dcfce7' : '#e0e7ff',
                  color: selectedEndpoint === 'send_multipart' ? '#15803d' : '#4338ca',
                  padding: '3px 8px',
                  borderRadius: 4
                }}>
                  {selectedEndpoint === 'send_multipart' ? 'POST' : selectedEndpoint === 'send_template' ? 'GET / POST' : 'GET'}
                </span>
                <span style={{ fontFamily: 'monospace', fontSize: '0.98rem', fontWeight: 700, color: '#0f172a' }}>
                  {selectedEndpoint === 'quota_check' ? '/api/activation/status' : '/business'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => copyToClipboard(selectedEndpoint === 'quota_check' ? `${baseUrl}/api/activation/status` : businessEndpoint, 'docs_ep')}
                style={{
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: 4,
                  padding: '4px 8px',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  color: '#0f172a',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4
                }}
              >
                {copiedKey === 'docs_ep' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                <span>{copiedKey === 'docs_ep' ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>

            {/* Description */}
            <p style={{ fontSize: '0.82rem', color: '#475569', margin: '0 0 14px 0', lineHeight: 1.5 }}>
              {selectedEndpoint === 'send_multipart' && 'Dispatches WhatsApp text messages and automatically uploads binary files or local Windows PDF paths to Meta CDN for delivery.'}
              {selectedEndpoint === 'send_template' && 'Sends an approved Meta WhatsApp Template message (or automatically falls back to your Default Template). Supports both simple comma-separated values and numbered parameters.'}
              {selectedEndpoint === 'send_get' && 'Lightweight HTTP GET query string method. Recommended for ERPs with custom URL template placeholders.'}
              {selectedEndpoint === 'test_ping' && 'Connection verification endpoint. Triggered by the "TEST CONNECTION" button in LogicReminder or Busy.'}
              {selectedEndpoint === 'quota_check' && 'Returns real-time SMS balance, total allocated quota, and license expiration status.'}
            </p>

            {/* Parameters Table for send_multipart */}
            {selectedEndpoint === 'send_multipart' && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>
                  Parameters (multipart/form-data):
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                        <th style={{ padding: '6px 8px', color: '#475569', fontWeight: 600 }}>Field</th>
                        <th style={{ padding: '6px 8px', color: '#475569', fontWeight: 600 }}>Type</th>
                        <th style={{ padding: '6px 8px', color: '#475569', fontWeight: 600 }}>Required</th>
                        <th style={{ padding: '6px 8px', color: '#475569', fontWeight: 600 }}>Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>receiverMobileNo</td>
                        <td style={{ padding: '6px 8px', color: '#64748b' }}>String</td>
                        <td style={{ padding: '6px 8px', color: '#dc2626', fontWeight: 600 }}>Yes</td>
                        <td style={{ padding: '6px 8px', color: '#334155' }}>Customer mobile number with or without country code</td>
                      </tr>
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>message</td>
                        <td style={{ padding: '6px 8px', color: '#64748b' }}>String</td>
                        <td style={{ padding: '6px 8px', color: '#d97706', fontWeight: 600 }}>Optional*</td>
                        <td style={{ padding: '6px 8px', color: '#334155' }}>Text body or caption for the document</td>
                      </tr>
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>UploadFile</td>
                        <td style={{ padding: '6px 8px', color: '#64748b' }}>File / String</td>
                        <td style={{ padding: '6px 8px', color: '#64748b' }}>Optional</td>
                        <td style={{ padding: '6px 8px', color: '#334155' }}>Binary PDF upload or local file path (e.g. <code>C:\Invoices\Bill.pdf</code>)</td>
                      </tr>
                      <tr>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>username</td>
                        <td style={{ padding: '6px 8px', color: '#64748b' }}>String</td>
                        <td style={{ padding: '6px 8px', color: '#64748b' }}>Optional</td>
                        <td style={{ padding: '6px 8px', color: '#334155' }}>Account email (e.g. <code>{user?.email || 'admin@gmail.com'}</code>)</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Parameters Table for send_template */}
            {selectedEndpoint === 'send_template' && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>
                  Parameters (Works with both GET URL &amp; POST Form):
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                        <th style={{ padding: '6px 8px', color: '#475569', fontWeight: 600 }}>Field</th>
                        <th style={{ padding: '6px 8px', color: '#475569', fontWeight: 600 }}>Required</th>
                        <th style={{ padding: '6px 8px', color: '#475569', fontWeight: 600 }}>Simple Explanation</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>receiverMobileNo</td>
                        <td style={{ padding: '6px 8px', color: '#dc2626', fontWeight: 600 }}>Yes</td>
                        <td style={{ padding: '6px 8px', color: '#334155' }}>Customer WhatsApp number (e.g. <code>919876543210</code> or <code>9876543210</code>)</td>
                      </tr>
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>templateName</td>
                        <td style={{ padding: '6px 8px', color: '#d97706', fontWeight: 600 }}>Optional*</td>
                        <td style={{ padding: '6px 8px', color: '#334155' }}>Exact approved template name (e.g. <code>orderdetails</code>). Leave blank to use your configured <b>Default Template</b>.</td>
                      </tr>
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>language</td>
                        <td style={{ padding: '6px 8px', color: '#64748b' }}>Optional</td>
                        <td style={{ padding: '6px 8px', color: '#334155' }}>Template language code (defaults to <code>en_US</code>, or <code>en</code> for <code>orderdetails</code>)</td>
                      </tr>
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>param1, param2...</td>
                        <td style={{ padding: '6px 8px', color: '#64748b' }}>Optional</td>
                        <td style={{ padding: '6px 8px', color: '#334155' }}>Values for template variables <code>{"{{1}}"}</code>, <code>{"{{2}}"}</code>... up to <code>param10</code></td>
                      </tr>
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>message</td>
                        <td style={{ padding: '6px 8px', color: '#64748b' }}>Optional</td>
                        <td style={{ padding: '6px 8px', color: '#334155' }}>Alternative to <code>param1, param2</code>: separate values with commas (e.g. <code>Rahul,INV-101,1500</code>)</td>
                      </tr>
                      <tr>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>UploadFile</td>
                        <td style={{ padding: '6px 8px', color: '#64748b' }}>Optional</td>
                        <td style={{ padding: '6px 8px', color: '#334155' }}>PDF/Image file or local path (e.g. <code>C:\Invoices\Bill.pdf</code>) for templates with a Document Header</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Code Box */}
            <div style={{
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              overflow: 'hidden',
              background: '#ffffff',
              marginBottom: 14
            }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 10px',
                background: '#f8fafc',
                borderBottom: '1px solid #e2e8f0',
                flexWrap: 'wrap',
                gap: 6
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {(['curl', 'js', 'python', 'php', 'csharp'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setSelectedLanguage(lang)}
                      style={{
                        padding: '2px 7px',
                        borderRadius: 4,
                        border: '1px solid',
                        borderColor: selectedLanguage === lang ? '#2563eb' : 'transparent',
                        background: selectedLanguage === lang ? '#eff6ff' : 'transparent',
                        color: selectedLanguage === lang ? '#1d4ed8' : '#64748b',
                        fontSize: '0.72rem',
                        fontWeight: selectedLanguage === lang ? 700 : 500,
                        cursor: 'pointer'
                      }}
                    >
                      {lang === 'curl' ? 'cURL' : lang === 'js' ? 'Node.js' : lang === 'python' ? 'Python' : lang === 'php' ? 'PHP' : 'C# (.NET)'}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => copyToClipboard(getCodeSnippet(), 'code_clean')}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: 4,
                    padding: '2px 7px',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    color: '#0f172a',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4
                  }}
                >
                  {copiedKey === 'code_clean' ? <Check size={11} color="#10b981" /> : <Copy size={11} />}
                  <span>{copiedKey === 'code_clean' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <pre style={{
                margin: 0,
                padding: 12,
                background: '#f8fafc',
                color: '#0f172a',
                fontFamily: 'Consolas, Monaco, monospace',
                fontSize: '0.78rem',
                lineHeight: 1.5,
                overflowX: 'auto',
                border: 'none'
              }}>
                {getCodeSnippet()}
              </pre>
            </div>

            {/* Response Preview */}
            <div style={{
              padding: '8px 12px',
              borderRadius: 6,
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              fontSize: '0.76rem',
              color: '#14532d',
              fontFamily: 'monospace'
            }}>
              <b>Response (200 OK):</b> SUCCESS: Message dispatched successfully. ID: wamid.HBgMOTE3MDc4...
            </div>
          </div>
        </div>
      )}

      {/* ─── TEMPLATE SENDING GUIDE (NON-DEVELOPER FRIENDLY) ──────── */}
      {activeMainTab === 'setup' && (
        <div className="card" style={{ padding: 18, borderRadius: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#0f172a' }}>
                How to Send WhatsApp Template Messages (No Developer Needed)
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                Follow these simple steps to send approved Meta templates from your billing software or browser.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveMainTab('docs');
                setSelectedEndpoint('send_template');
              }}
              style={{
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: 6,
                padding: '6px 12px',
                fontSize: '0.76rem',
                fontWeight: 600,
                color: '#1d4ed8',
                cursor: 'pointer'
              }}
            >
              View Full Template Docs →
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 14 }}>
            <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                1. Default Template (Automatic)
              </div>
              <div style={{ fontSize: '0.76rem', color: '#475569', lineHeight: 1.5 }}>
                If a <b>Default Template</b> is configured in system settings, you do not need to pass a template name. Every message sent to <code>/business</code> automatically uses your default approved template.
              </div>
            </div>

            <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                2. Choose a Specific Template
              </div>
              <div style={{ fontSize: '0.76rem', color: '#475569', lineHeight: 1.5 }}>
                To use a specific template from <b>Meta Templates Manager</b>, simply add <code>templateName=your_template_name</code> (for example: <code>orderdetails</code>) and optional <code>language=en_US</code>.
              </div>
            </div>

            <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                3. Fill Variables ({"{{1}}, {{2}}"})
              </div>
              <div style={{ fontSize: '0.76rem', color: '#475569', lineHeight: 1.5 }}>
                Pass values using <code>param1</code>, <code>param2</code>... <b>OR</b> simply separate values with a comma in <code>message</code> (example: <code>Rahul,INV-101,1500</code>). Attach PDF bills in <code>UploadFile</code>.
              </div>
            </div>
          </div>

          <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 8, padding: '10px 12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#334155' }}>
                Ready-to-Use Browser / ERP URL Example (Just replace phone number &amp; template name):
              </span>
              <button
                type="button"
                onClick={() => copyToClipboard(
                  `${businessEndpoint}?receiverMobileNo=919876543210&templateName=orderdetails&message=Rahul,INV-1024,1500&username=${user?.email || 'admin@gmail.com'}`,
                  'tpl_url_example'
                )}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 4,
                  padding: '3px 8px',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  color: '#0f172a',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4
                }}
              >
                {copiedKey === 'tpl_url_example' ? <Check size={11} color="#10b981" /> : <Copy size={11} />}
                <span>{copiedKey === 'tpl_url_example' ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>
            <div style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: '#1e293b', wordBreak: 'break-all' }}>
              {`${businessEndpoint}?receiverMobileNo=919876543210&templateName=orderdetails&message=Rahul,INV-1024,1500&username=${user?.email || 'admin@gmail.com'}`}
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 3: LIVE MESSAGE TESTER ───────────────────────────── */}
      {activeMainTab === 'test' && (
        <div className="card" style={{ padding: 18, borderRadius: 10, maxWidth: 580 }}>
          <div style={{ fontSize: '0.96rem', fontWeight: 700, margin: '0 0 2px 0', color: '#0f172a' }}>
            Interactive Message Tester
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b', margin: '0 0 14px 0' }}>
            Sends a real-time WhatsApp message through <code>/business</code> to verify API connectivity.
          </div>

          <form onSubmit={handleLiveTest} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: 3 }}>
                Receiver Mobile Number *
              </label>
              <input
                type="text"
                className="input-field"
                placeholder="e.g. 9876543210 (with or without 91)"
                value={testNumber}
                onChange={(e) => setTestNumber(e.target.value)}
                required
              />
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: 3 }}>
                Message Text *
              </label>
              <textarea
                className="input-field"
                rows={2}
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                required
              />
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: 3 }}>
                Attach Document / PDF Bill (UploadFile - Optional)
              </label>
              <input
                type="file"
                className="input-field"
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                onChange={(e) => setTestFile(e.target.files?.[0] || null)}
              />
            </div>

            <button
              type="submit"
              disabled={testLoading}
              className="btn btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '9px 14px',
                fontSize: '0.84rem',
                marginTop: 4
              }}
            >
              {testLoading ? (
                <span>Sending via Meta Cloud API...</span>
              ) : (
                <>
                  <Send size={14} />
                  <span>Send Test Message</span>
                </>
              )}
            </button>

            {testResponse && (
              <div style={{
                marginTop: 6,
                padding: 8,
                borderRadius: 6,
                fontSize: '0.78rem',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 6,
                background: testResponse.success ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                border: testResponse.success ? '1px solid #10b981' : '1px solid #ef4444',
                color: testResponse.success ? '#065f46' : '#991b1b'
              }}>
                {testResponse.success ? <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} /> : <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />}
                <div style={{ wordBreak: 'break-all' }}>{testResponse.msg}</div>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
};
