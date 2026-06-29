import io
import json
import re
import os
import base64
import httpx
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from PIL import Image

app = FastAPI(title="VLM Massing Design Critic")

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

OLLAMA_HOST = "http://localhost:11434"

def get_vlm_description_prompt(user_prompt: str):
    return (
        "You are a professional Architect and expert urban planner.\n"
        "Analyze the provided image (a screenshot of a 3D urban massing model in first person perspective) specifically paying attention to the user's design goal.\n\n"
        f"User's Design Goal: \"{user_prompt}\"\n\n"
        "Evaluation Guidelines:\n"
        "1. Identify the spatial composition (e.g., perimeter block, podium-tower, skyline, continuous wall-porosity).\n"
        "2. Evaluate Volumetrics & Scale: analyze building height distribution, skyline profile, scale transitions, density, and canyon effects.\n"
        "3. Evaluate Pedestrian & Ground Interface: assess building setbacks/stepbacks, street edge definition, block permeability, and pedestrian scale.\n"
        "4. Evaluate Public Space for Activity: critique how public spaces, plazas, courtyards, or parks are integrated, sized, and activated.\n"
        "5. Evaluate Horizontal Linkages & Skybridges: analyze connectivity between structures, building bridges, linkages, and mid-level access points.\n"
        "6. Express your observations and critiques using professional architectural and urban design terminology.\n\n"
        "Provide your evaluation ONLY as a valid JSON object matching the following structure. Do NOT include any markdown formatting, do NOT wrap it in ```json blocks. Just return raw JSON. If you must use quotes inside JSON strings, escape them properly.\n\n"
        "JSON structure:\n"
        "{\n"
        "  \"summary\": \"Brief description of the visible block distribution and building typology.\",\n"
        "  \"volumetric_critique\": \"Critique of building height distribution, skyline profile, scale transitions, and volumetric density.\",\n"
        "  \"pedestrian_critique\": \"Critique of setbacks, block permeability, street enclosure, and human scale.\",\n"
        "  \"publicSpace_critique\": \"Critique of plazas, courtyards, green spaces, and activation for public activities.\",\n"
        "  \"horizontaLinkage_critique\": \"Critique of mid-level bridges, physical linkages, and skybridge connectivity between masses.\"\n"
        "}"
    )

def get_judge_prompt(user_prompt: str, vlm_critique: dict):
    if "critique" in vlm_critique and vlm_critique.get("critique"):
        analysis_details = f"Raw VLM Analysis (Unstructured):\n{vlm_critique['critique']}"
    else:
        analysis_details = (
            f"- Summary: {vlm_critique.get('summary', '')}\n"
            f"- Volumetric Critique: {vlm_critique.get('volumetric_critique', '')}\n"
            f"- Pedestrian Critique: {vlm_critique.get('pedestrian_critique', '')}\n"
            f"- Public Space Critique: {vlm_critique.get('publicSpace_critique', '')}\n"
            f"- Horizontal Linkage Critique: {vlm_critique.get('horizontaLinkage_critique', '')}"
        )

    return (
        "You are a strict, professional Architectural Judge.\n"
        "Your task is to compare the VLM's visual analysis of a massing model against the user's design goal, compute an alignment score, and provide actionable advice.\n\n"
        f"User's Design Goal: \"{user_prompt}\"\n\n"
        "VLM Visual Analysis:\n"
        f"{analysis_details}\n\n"
        "Scoring Instructions:\n"
        "1. Assess how well the visual characteristics described by the VLM align with the User's Design Goal.\n"
        "2. Assign a score between 1.0 (no alignment or completely counter-productive massing) and 10.0 (perfect alignment meeting all aspects of the design goal).\n"
        "3. Provide 3-4 specific, highly actionable architectural advice points to improve the alignment. Each advice point must be a concrete physical suggestion.\n\n"
        "Provide your output ONLY as a valid JSON object matching the following structure. Do NOT include any markdown formatting, do NOT wrap it in ```json blocks. Just return raw JSON. If you must use quotes inside JSON strings, escape them properly.\n\n"
        "JSON structure:\n"
        "{\n"
        "  \"score\": 7.5,\n"
        "  \"advice\": [\n"
        "    \"Actionable physical suggestion 1.\",\n"
        "    \"Actionable physical suggestion 2.\",\n"
        "    \"Actionable physical suggestion 3.\"\n"
        "  ]\n"
        "}"
    )

def get_system_prompt(user_prompt: str):
    # Retained for fallback compatibility if needed
    return (
        "You are a professional Architect and expert urban planner.\n"
        "Analyze the provided image (a screenshot of a 3D urban massing model in first person perspective) against the user's design goal/steer.\n\n"
        f"User's Design Goal: \"{user_prompt}\"\n\n"
        "Evaluation Guidelines:\n"
        "1. Identify the spatial composition (e.g., perimeter block, podium-tower, skyline, continuous wall-porosity).\n"
        "2. Evaluate Volumetrics & Scale: analyze building height distribution, skyline profile, scale transitions, density, and canyon effects.\n"
        "3. Evaluate Pedestrian & Ground Interface: assess building setbacks/stepbacks, street edge definition, block permeability, and pedestrian scale.\n"
        "4. Evaluate Public Space for Activity: critique how public spaces, plazas, courtyards, or parks are integrated, sized, and activated.\n"
        "5. Evaluate Horizontal Linkages & Skybridges: analyze connectivity between structures, building bridges, linkages, and mid-level access points.\n"
        "6. Express your critique using professional architectural and urban design terminology.\n\n"
        "Provide your evaluation ONLY as a valid JSON object matching the following structure. Do NOT include any markdown formatting, do NOT wrap it in ```json blocks. Just return raw JSON. If you must use quotes inside JSON string, escape them properly.\n\n"
        "JSON structure:\n"
        "{\n"
        "  \"score\": 6.5,\n"
        "  \"summary\": \"Brief description of the visible block distribution and building typology.\",\n"
        "  \"volumetric_critique\": \"Critique of building height distribution, skyline profile, scale transitions, and volumetric density.\",\n"
        "  \"pedestrian_critique\": \"Critique of setbacks, block permeability, street enclosure, and human scale.\",\n"
        "  \"publicSpace_critique\": \"Critique of plazas, courtyards, green spaces, and activation for public activities.\",\n"
        "  \"horizontaLinkage_critique\": \"Critique of mid-level bridges, physical linkages, and skybridge connectivity between masses.\",\n"
        "  \"advice\": [\n"
        "    \"Actionable volumetric or density scale suggestion.\",\n"
        "    \"Actionable pedestrian frontage or ground interface suggestion.\",\n"
        "    \"Actionable public space/activity activation suggestion.\",\n"
        "    \"Actionable horizontal linkage or skybridge connectivity suggestion.\"\n"
        "  ]\n"
        "}"
    )

def clean_newlines_in_json_strings(json_str: str) -> str:
    in_string = False
    escaped = False
    result = []
    for char in json_str:
        if char == '"' and not escaped:
            in_string = not in_string
            result.append(char)
        elif in_string:
            if char == '\n':
                result.append('\\n')
            elif char == '\r':
                result.append('\\r')
            elif char == '\t':
                result.append('\\t')
            else:
                result.append(char)
            if char == '\\':
                escaped = not escaped
            else:
                escaped = False
        else:
            result.append(char)
            escaped = False
    return "".join(result)

def parse_json_from_text(text: str):
    try:
        cleaned = text.strip()
        # Find JSON boundaries
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1:
            json_str = cleaned[start:end+1]
            # Clean up common illegal JSON escape sequences:
            # Replace escaped single quotes (\') which are invalid in JSON
            json_str = json_str.replace("\\'", "'")
            # Escape literal control characters inside double quoted strings
            json_str = clean_newlines_in_json_strings(json_str)
            return json.loads(json_str)
            
        # Try direct parse with clean up
        cleaned_fallback = cleaned.replace("\\'", "'")
        cleaned_fallback = clean_newlines_in_json_strings(cleaned_fallback)
        return json.loads(cleaned_fallback)
    except Exception as e:
        # Fallback if VLM output is not valid JSON
        return {
            "score": 5.0,
            "summary": "Massing design uploaded.",
            "volumetric_critique": "Failed to parse volumetric critique from VLM output.",
            "pedestrian_critique": "Failed to parse pedestrian critique from VLM output.",
            "publicSpace_critique": "Failed to parse public space critique from VLM output.",
            "horizontaLinkage_critique": "Failed to parse horizontal linkage critique from VLM output.",
            "critique": f"Raw VLM Output (failed to parse JSON): {text}",
            "advice": ["Check your design parameters.", "Ensure the prompt is clear.", "Try iterating again."]
        }

async def evaluate_mock(user_prompt: str):
    # Simulated VLM response tailored slightly to user_prompt content
    prompt_lower = user_prompt.lower()
    
    # Defaults
    score = 6.2
    summary = "A medium-density urban layout featuring several rectangular block massings arranged in a grid-like street network."
    critique = "The current layout exhibits uniform building heights and clean setbacks, which creates a structured street edge. However, it lacks vertical variety and visual landmarks. It only partially addresses the design goal as the spatial configuration feels monolithic and repetitive."
    advice = [
        "Introduce height variation by designating 1-2 corner blocks as taller focal points.",
        "Recess the ground level on street-facing facades to create pedestrian arcades and active frontages.",
        "Break the uniform block volumes with setbacks or terraced stepping on the upper levels to optimize solar access."
    ]
    
    if "solar" in prompt_lower or "sun" in prompt_lower or "light" in prompt_lower:
        score = 5.5
        summary = "A high-density grid block configuration with uniform building heights casting substantial shadow sweeps."
        critique = "The monolithic volumes on the south and east boundaries block critical winter sun from reaching the central courtyard. Setbacks are too shallow to mitigate shadows at mid-day."
        advice = [
            "Apply terracing (stepping back the massing floor-by-floor) starting from the 3rd floor on the southern blocks.",
            "Reduce block heights on the south side and shift density towards the north side to create a solar gradient.",
            "Increase street setbacks to widen the solar corridor for the pedestrian streets."
        ]
    elif "green" in prompt_lower or "park" in prompt_lower or "open space" in prompt_lower or "pedestrian" in prompt_lower:
        score = 6.8
        summary = "An urban block layout featuring a continuous building perimeter with a central enclosed space."
        critique = "The perimeter block structure creates a very clear definition between public streets and the private interior courtyard. However, access to the courtyard is restricted and there is no visible connection to public green corridors."
        advice = [
            "Create a double-height pedestrian gateway or arcade breakthrough on the ground floor of the central blocks to connect open spaces.",
            "Incorporate mid-block public plazas by removing or setting back a portion of the building volume.",
            "Convert flat roof profiles into landscaped green roofs/terraces for communal use."
        ]
    elif "density" in prompt_lower or "height" in prompt_lower or "landmark" in prompt_lower or "skyline" in prompt_lower:
        score = 7.0
        summary = "A varied skyline configuration with alternating medium and high rise massings."
        critique = "The distribution of height shows a good initial intent to form a rhythmic skyline. However, the tallest block is situated in the middle of a narrow street width, creating a canyon effect and visual obstruction rather than a clear focal landmark."
        advice = [
            "Relocate the tallest building volume to the major street intersection corner block to establish a clear visual landmark.",
            "Create a tapered skyline step-down towards the adjacent low-rise historic residential zone.",
            "Introduce building bridges on mid-levels to link high-density towers and create sky gardens."
        ]

    return {
        "score": score,
        "summary": summary,
        "critique": critique,
        "advice": advice
    }

@app.get("/api/status")
async def get_ollama_status():
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            response = await client.get(f"{OLLAMA_HOST}/api/tags")
            if response.status_code == 200:
                data = response.json()
                models = [m["name"] for m in data.get("models", [])]
                return {"status": "connected", "models": models}
            return {"status": "error", "message": f"Unexpected Ollama status: {response.status_code}", "models": []}
    except Exception as e:
        return {"status": "disconnected", "message": str(e), "models": []}

@app.post("/api/evaluate")
async def evaluate_design(
    file: UploadFile = File(...),
    prompt: str = Form(...),
    engine: str = Form("mock"),
    model: str = Form("llava:latest")
):
    try:
        image_bytes = await file.read()
        
        # Validate image using PIL
        try:
            img = Image.open(io.BytesIO(image_bytes))
            img.verify()
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid image file format.")
            
        if engine == "mock":
            result = await evaluate_mock(prompt)
            return JSONResponse(content=result)
            
        # Live Ollama connection - Two-Stage Pipeline
        
        # --- STAGE 1: VLM Description (Multi-modal) ---
        encoded_image = base64.b64encode(image_bytes).decode("utf-8")
        vlm_prompt = get_vlm_description_prompt(prompt)
        
        stage1_payload = {
            "model": model,
            "messages": [
                {
                    "role": "user",
                    "content": vlm_prompt,
                    "images": [encoded_image]
                }
            ],
            "stream": False,
            "options": {
                "temperature": 0.1
            }
        }
        
        async with httpx.AsyncClient(timeout=180.0) as client:
            response1 = await client.post(f"{OLLAMA_HOST}/api/chat", json=stage1_payload)
            if response1.status_code != 200:
                raise ValueError(f"Ollama Stage 1 (VLM) API Error: {response1.text}")
            
            data1 = response1.json()
            generated_text1 = data1["message"]["content"]
            stage1_result = parse_json_from_text(generated_text1)
            
        # --- STAGE 2: Text LLM Judge ---
        judge_prompt = get_judge_prompt(prompt, stage1_result)
        
        stage2_payload = {
            "model": model,
            "messages": [
                {
                    "role": "user",
                    "content": judge_prompt
                }
            ],
            "stream": False,
            "options": {
                "temperature": 0.1
            }
        }
        
        async with httpx.AsyncClient(timeout=180.0) as client:
            response2 = await client.post(f"{OLLAMA_HOST}/api/chat", json=stage2_payload)
            if response2.status_code != 200:
                raise ValueError(f"Ollama Stage 2 (Judge) API Error: {response2.text}")
                
            data2 = response2.json()
            generated_text2 = data2["message"]["content"]
            stage2_result = parse_json_from_text(generated_text2)
            
        # Merge results from both stages
        merged_result = {
            "score": stage2_result.get("score", 5.0),
            "summary": stage1_result.get("summary", "Massing design uploaded."),
            "volumetric_critique": stage1_result.get("volumetric_critique", "No volumetric critique available."),
            "pedestrian_critique": stage1_result.get("pedestrian_critique", "No pedestrian critique available."),
            "publicSpace_critique": stage1_result.get("publicSpace_critique", "No public space critique available."),
            "horizontaLinkage_critique": stage1_result.get("horizontaLinkage_critique", "No horizontal linkage critique available."),
            "advice": stage2_result.get("advice", ["Iterate on your design parameters.", "Ensure the prompt is clear."])
        }
        
        # If Stage 1 had failed to parse and returned fallback, we should make sure we preserve the raw VLM text
        if "critique" in stage1_result:
            merged_result["critique"] = stage1_result["critique"]
            
        return JSONResponse(content=merged_result)
            
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})

# Mount static files
static_dir = os.path.join(os.path.dirname(__file__), "static")
os.makedirs(static_dir, exist_ok=True)
app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
