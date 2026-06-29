# AetherPlan VLM - Massing Design Critic

A web-based interactive tool for urban planners and architects to critique 3D urban massing designs. Upload screenshots of your massing models, specify design steers, and get real-time evaluations from a local Vision-Language Model (VLM).

The app evaluates designs against four architectural criteria:
1. **Volumetrics & Scale**
2. **Pedestrian & Ground Interface**
3. **Public Space for Activity**
4. **Horizontal Linkages & Skybridges**

---

## Technical Stack

- **Backend**: FastAPI, Uvicorn, Python PIL (Pillow), HTTPX
- **Frontend**: Vanilla Javascript, CSS3 (Modern dark-themed UI, SVG radial charts), FontAwesome Icons
- **VLM Engine**: Local [Ollama](https://ollama.com/) running the `llava` vision model

---

## Setup & Installation

### 1. Configure Local Ollama (With CORS)
For the web application to query your local Ollama server directly, you must configure Ollama to allow Cross-Origin Resource Sharing (CORS).

- **Windows**:
  1. Close Ollama from the Windows taskbar.
  2. Open the Start menu, search for **Environment Variables**, and click **Edit the system environment variables**.
  3. Under User Variables, click **New...**.
  4. Set **Variable name** to `OLLAMA_ORIGINS` and **Variable value** to `*`.
  5. Restart the Ollama application.
- **macOS**:
  1. Open Terminal.
  2. Run `launchctl setenv OLLAMA_ORIGINS "*"`
  3. Restart the Ollama application.
- **Linux**:
  1. Edit the systemd service configuration: `sudo systemctl edit ollama.service`
  2. Under the `[Service]` section, add: `Environment="OLLAMA_ORIGINS=*"`
  3. Reload systemd and restart the service:
     ```bash
     sudo systemctl daemon-reload
     sudo systemctl restart ollama
     ```

### 2. Pull the llava Vision Model
Open your terminal and pull the default vision-language model:
```bash
ollama pull llava
```

### 3. Install Python Dependencies
Clone this repository, navigate to the folder, create a Python virtual environment, and install dependencies:

```bash
# Create virtual environment
python -m venv venv

# Activate virtual environment
# Windows:
.\venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

# Install requirements
pip install -r requirements.txt
```

---

## How to Run

1. Make sure your Ollama app/service is running.
2. Start the FastAPI backend server:
   ```bash
   python app.py
   ```
3. Open your browser to: **[http://localhost:8001](http://localhost:8001)**

---

## Key Features

- **Mock Engine**: Runs simulated reviews instantly using prompt analysis (ideal for quick tests or offline demonstrations).
- **Live VLM Engine**: Connects directly to your local Ollama daemon to analyze structural shapes, perspective shadows, street wall volumes, and linkages.
- **JSON Correction Preprocessor**: Cleans raw unescaped VLM outputs (like literal newlines and tabs) to prevent JSON parse errors.
- **Interactive Card Stack**: Keeps a local storage-backed history of all your critique iterations with visual badges and expand-to-lightbox screenshots.
